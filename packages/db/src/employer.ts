/**
 * Employer side.
 *  - Pipeline: candidates who applied to (or were referred into) the company's jobs through ReferOrg.
 *    Agent queues and skipped jobs are private to the candidate and never shown.
 *  - One-click rejection reason: the candidate gets the real reason plus tips. Employer reasons are
 *    labelled "from the employer", never mixed up with AI estimates.
 *  - Near-miss pool: candidates an employer marked as "strong, just missed" AND who opted in.
 *    Employers see skills and experience but no name or contact until the candidate accepts an intro.
 */
import { and, count, desc, eq, gt, inArray, sql } from "drizzle-orm";
import type { Db } from "./index";
import {
  applications, candidateProfiles, companies, employerMembers, introRequests, jobFits, jobs, rejectionReasons, users,
} from "./schema";
import { notify, REJECTION_TIPS, RuleError, type RejectionCategory } from "./services";
import { MAX_REJECTION_TAGS, REJECTION_LABELS, REJECTION_TAGS, tagsFor } from "./statuses";
import { verifiedSince } from "./verify";

export const VISIBLE_TO_EMPLOYER = ["applied", "acknowledged", "interview", "offer", "hired", "rejected"] as const;
export const EMPLOYER_STATUSES = ["acknowledged", "interview", "offer", "hired"] as const;
export const MAX_INTROS_PER_DAY = 20;

/** Companies this person may act for (verified in the last 6 months). */
export async function employerCompanies(db: Db, userId: string) {
  return db.select({ id: companies.id, name: companies.name, slug: companies.slug, tier: companies.tier, jobTitle: employerMembers.jobTitle })
    .from(employerMembers).innerJoin(companies, eq(companies.id, employerMembers.companyId))
    .where(and(eq(employerMembers.userId, userId), gt(employerMembers.verifiedAt, verifiedSince())))
    .orderBy(companies.name);
}

async function assertMember(db: Db, userId: string, companyId: string) {
  const [m] = await db.select({ id: employerMembers.id }).from(employerMembers)
    .where(and(eq(employerMembers.userId, userId), eq(employerMembers.companyId, companyId), gt(employerMembers.verifiedAt, verifiedSince())))
    .limit(1);
  if (!m) throw new RuleError("You're not verified as hiring at this company.");
}

/** Loads an application and checks the employer may act on it. */
async function employerApplication(db: Db, employerUserId: string, applicationId: string) {
  const [row] = await db.select({ app: applications, job: jobs }).from(applications)
    .innerJoin(jobs, eq(jobs.id, applications.jobId)).where(eq(applications.id, applicationId)).limit(1);
  if (!row) throw new RuleError("Application not found.");
  await assertMember(db, employerUserId, row.job.companyId);
  if (!(VISIBLE_TO_EMPLOYER as readonly string[]).includes(row.app.status)) throw new RuleError("Application not found.");
  return row;
}

export async function employerPipeline(db: Db, employerUserId: string, companyId: string) {
  await assertMember(db, employerUserId, companyId);
  const rows = await db.select({
    id: applications.id, status: applications.status, route: applications.route, appliedAt: applications.appliedAt,
    candidate: users.fullName, headline: candidateProfiles.headline, years: candidateProfiles.yearsExperience,
    jobTitle: jobs.title, jobCity: jobs.city, fit: jobFits.score,
  })
    .from(applications)
    .innerJoin(jobs, eq(jobs.id, applications.jobId))
    .innerJoin(users, eq(users.id, applications.userId))
    .leftJoin(candidateProfiles, eq(candidateProfiles.userId, applications.userId))
    .leftJoin(jobFits, and(eq(jobFits.userId, applications.userId), eq(jobFits.jobId, applications.jobId)))
    .where(and(eq(jobs.companyId, companyId), inArray(applications.status, [...VISIBLE_TO_EMPLOYER])))
    .orderBy(sql`case when ${applications.route} = 'referral' then 0 else 1 end`, desc(applications.appliedAt))
    .limit(200);
  const reasons = rows.length ? await db.select({ applicationId: rejectionReasons.applicationId, category: rejectionReasons.category, nearMiss: rejectionReasons.nearMiss, tags: rejectionReasons.tags })
    .from(rejectionReasons)
    .where(and(inArray(rejectionReasons.applicationId, rows.map((r) => r.id)), eq(rejectionReasons.source, "employer"))) : [];
  const byApp = new Map(reasons.map((r) => [r.applicationId, r]));
  return rows.map((r) => ({ ...r, employerReason: byApp.get(r.id) ?? null }));
}

/** One click: reject with a reason. The candidate is told the reason and what to do next. */
export async function employerReject(db: Db, input: {
  employerUserId: string; applicationId: string; category: RejectionCategory; tags: string[]; detail?: string; nearMiss?: boolean;
}) {
  if (!(input.category in REJECTION_TIPS)) throw new RuleError("Pick a broad reason.");
  const tagIds = [...new Set(input.tags ?? [])];
  if (tagIds.length === 0) throw new RuleError("Pick at least one specific tag.");
  if (tagIds.length > MAX_REJECTION_TAGS) throw new RuleError(`Pick up to ${MAX_REJECTION_TAGS} tags.`);
  const allowed = new Set(REJECTION_TAGS[input.category].map((t) => t.id));
  if (tagIds.some((t) => !allowed.has(t))) throw new RuleError("Those tags don't belong to that reason.");
  const tagLabels = tagsFor(input.category, tagIds);
  const { app, job } = await employerApplication(db, input.employerUserId, input.applicationId);
  const [given] = await db.select({ id: rejectionReasons.id }).from(rejectionReasons)
    .where(and(eq(rejectionReasons.applicationId, app.id), eq(rejectionReasons.source, "employer"))).limit(1);
  if (given) throw new RuleError("You've already sent a reason for this application.");
  if (app.status === "hired") throw new RuleError("This person was hired.");

  const [company] = await db.select({ name: companies.name }).from(companies).where(eq(companies.id, job.companyId));
  await db.transaction(async (tx) => {
    await tx.insert(rejectionReasons).values({
      applicationId: app.id, category: input.category, detail: input.detail?.trim().slice(0, 500) || null,
      source: "employer", givenByUserId: input.employerUserId, nearMiss: Boolean(input.nearMiss), tags: tagIds,
    });
    await tx.update(applications).set({ status: "rejected", statusSource: "confirmed", updatedAt: new Date() }).where(eq(applications.id, app.id));
    await notify(tx as unknown as Db, {
      userId: app.userId, kind: "rejection_reason", dedupeKey: `reject:${app.id}`, link: "/decoder",
      title: `${company.name} shared why: ${REJECTION_LABELS[input.category]} (${tagLabels.map((t) => t.label).join(", ")})`.slice(0, 200),
      body: (input.nearMiss ? "They marked you as a strong candidate who just missed. " : "") + tagLabels[0].tip,
    });
  });
}

/** Move a candidate forward (confirmed by the employer, so the candidate's tracker shows "confirmed"). */
export async function employerSetStatus(db: Db, input: { employerUserId: string; applicationId: string; status: (typeof EMPLOYER_STATUSES)[number] }) {
  if (!(EMPLOYER_STATUSES as readonly string[]).includes(input.status)) throw new RuleError("Unknown status.");
  const { app } = await employerApplication(db, input.employerUserId, input.applicationId);
  if (app.status === "rejected") throw new RuleError("This application was already closed with a reason.");
  await db.update(applications).set({ status: input.status, statusSource: "confirmed", updatedAt: new Date() }).where(eq(applications.id, app.id));
}

// ---------------- near-miss pool ----------------

/** Opted-in candidates marked "near miss" by any employer. No names, no contact details. */
export async function nearMissPool(db: Db, employerUserId: string, companyId: string) {
  await assertMember(db, employerUserId, companyId);
  const marks = db.select({
    userId: applications.userId,
    nearMisses: sql<number>`count(*)::int`.as("near_misses"),
    categories: sql<string[]>`array_agg(distinct ${rejectionReasons.category}::text)`.as("categories"),
  }).from(rejectionReasons).innerJoin(applications, eq(applications.id, rejectionReasons.applicationId))
    .where(and(eq(rejectionReasons.nearMiss, true), eq(rejectionReasons.source, "employer")))
    .groupBy(applications.userId).as("marks");

  const rows = await db.select({
    candidateId: candidateProfiles.userId, headline: candidateProfiles.headline, years: candidateProfiles.yearsExperience,
    cities: candidateProfiles.cities, roles: candidateProfiles.targetRoles, nearMisses: marks.nearMisses, categories: marks.categories,
    introStatus: introRequests.status,
  })
    .from(candidateProfiles)
    .innerJoin(marks, eq(marks.userId, candidateProfiles.userId))
    .leftJoin(introRequests, and(eq(introRequests.candidateId, candidateProfiles.userId), eq(introRequests.companyId, companyId)))
    .where(eq(candidateProfiles.openToPool, true))
    .orderBy(desc(marks.nearMisses))
    .limit(100);
  return rows.map((r) => ({ ...r, categories: (r.categories ?? []).map((c) => REJECTION_LABELS[c as RejectionCategory] ?? c) }));
}

export async function requestIntro(db: Db, input: { employerUserId: string; companyId: string; candidateId: string; message: string }) {
  await assertMember(db, input.employerUserId, input.companyId);
  const message = input.message.trim();
  if (message.length < 20) throw new RuleError("Write a short message (at least 20 characters): the role and why they fit.");

  const [eligible] = await db.select({ id: candidateProfiles.userId }).from(candidateProfiles)
    .innerJoin(applications, eq(applications.userId, candidateProfiles.userId))
    .innerJoin(rejectionReasons, and(eq(rejectionReasons.applicationId, applications.id), eq(rejectionReasons.nearMiss, true)))
    .where(and(eq(candidateProfiles.userId, input.candidateId), eq(candidateProfiles.openToPool, true))).limit(1);
  if (!eligible) throw new RuleError("This person isn't in the pool any more.");

  const dayAgo = new Date(Date.now() - 864e5);
  const [{ n }] = await db.select({ n: count() }).from(introRequests)
    .where(and(eq(introRequests.companyId, input.companyId), gt(introRequests.createdAt, dayAgo)));
  if (Number(n) >= MAX_INTROS_PER_DAY) throw new RuleError(`Your company can send up to ${MAX_INTROS_PER_DAY} intro requests a day.`);

  const [company] = await db.select({ name: companies.name }).from(companies).where(eq(companies.id, input.companyId));
  const [row] = await db.insert(introRequests).values({
    companyId: input.companyId, candidateId: input.candidateId, requestedByUserId: input.employerUserId, message: message.slice(0, 1000),
  }).onConflictDoNothing().returning({ id: introRequests.id });
  if (!row) throw new RuleError("You've already asked this person.");
  await notify(db, {
    userId: input.candidateId, kind: "intro", dedupeKey: `intro:${row.id}`, link: "/profile#intros",
    title: `${company.name} would like to talk to you`, body: "Accept to share your name and email with them, or decline. They can't see who you are until you accept.",
  });
  return row;
}

/** Candidate accepts or declines. Accepting reveals their name and email to that company only. */
export async function respondIntro(db: Db, input: { candidateId: string; introId: string; accept: boolean }) {
  const [intro] = await db.update(introRequests)
    .set({ status: input.accept ? "accepted" : "declined", respondedAt: new Date() })
    .where(and(eq(introRequests.id, input.introId), eq(introRequests.candidateId, input.candidateId), eq(introRequests.status, "requested")))
    .returning();
  if (!intro) throw new RuleError("This request was already answered.");
  if (input.accept) {
    const [who] = await db.select({ name: users.fullName }).from(users).where(eq(users.id, input.candidateId));
    await notify(db, {
      userId: intro.requestedByUserId, kind: "intro_accepted", dedupeKey: `intro-ok:${intro.id}`, link: "/employer?tab=pool",
      title: `${who.name} accepted your intro request`, body: "Their email is now visible on your Near-miss pool page.",
    });
  }
}

/** For the candidate: intro requests they've received. */
export async function myIntroRequests(db: Db, candidateId: string) {
  return db.select({ id: introRequests.id, company: companies.name, message: introRequests.message, status: introRequests.status, createdAt: introRequests.createdAt })
    .from(introRequests).innerJoin(companies, eq(companies.id, introRequests.companyId))
    .where(eq(introRequests.candidateId, candidateId)).orderBy(desc(introRequests.createdAt));
}

/** For the employer: intros they asked for; contact details only for accepted ones. */
export async function companyIntros(db: Db, employerUserId: string, companyId: string) {
  await assertMember(db, employerUserId, companyId);
  const rows = await db.select({ id: introRequests.id, status: introRequests.status, createdAt: introRequests.createdAt,
    name: users.fullName, email: users.email, headline: candidateProfiles.headline })
    .from(introRequests).innerJoin(users, eq(users.id, introRequests.candidateId))
    .leftJoin(candidateProfiles, eq(candidateProfiles.userId, introRequests.candidateId))
    .where(eq(introRequests.companyId, companyId)).orderBy(desc(introRequests.createdAt));
  return rows.map((r) => r.status === "accepted" ? r : { ...r, name: null, email: null });
}
