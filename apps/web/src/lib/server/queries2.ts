import { and, asc, count, desc, eq, gt, ilike, inArray, or, sql } from "drizzle-orm";
import {
  applications, companies, jobs, people, referralRequests, referrers, rejectionReasons, users,
} from "@referorg/db";
import { verifiedSince } from "@referorg/db";
import { getDb } from "./db";

export async function getSidebarTargets() {
  const db = getDb();
  const rows = await db.select({ slug: companies.slug, name: companies.name, city: companies.hqCity })
    .from(companies).orderBy(asc(companies.name)).limit(4);
  const swatches = ["linear-gradient(135deg,#F2C14E,#1F6B4F)", "linear-gradient(135deg,#3A7BD5,#1B2A4A)", "linear-gradient(135deg,#C8F04B,#2F5D3A)", "linear-gradient(135deg,#9CC9FF,#2B3A6B)"];
  return rows.map((r, i) => ({ slug: r.slug, company: r.name, role: r.city ?? "", swatch: swatches[i % swatches.length] }));
}

export async function getOpenJobs(city?: string, q?: string) {
  const db = getDb();
  const term = (q ?? "").trim().slice(0, 60).replace(/[%_\\]/g, "");
  const where = and(
    eq(jobs.isOpen, true),
    city ? ilike(jobs.city, `${city.replace(/[%_\\]/g, "")}%`) : undefined,
    term ? or(ilike(jobs.title, `%${term}%`), ilike(companies.name, `%${term}%`)) : undefined,
  );
  return db.select({ id: jobs.id, title: jobs.title, city: jobs.city, workMode: jobs.workMode, postedAt: jobs.postedAt,
    applyUrl: jobs.applyUrl, company: companies.name, slug: companies.slug, tier: companies.tier })
    .from(jobs).innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(where).orderBy(sql`${jobs.postedAt} desc nulls last`, desc(jobs.createdAt)).limit(100);
}

export async function getMyApplications(userId: string) {
  const db = getDb();
  return db.select({ id: applications.id, status: applications.status, route: applications.route, fit: applications.fitScore,
    appliedAt: applications.appliedAt, updatedAt: applications.updatedAt, source: applications.statusSource,
    title: jobs.title, company: companies.name, slug: companies.slug })
    .from(applications).innerJoin(jobs, eq(jobs.id, applications.jobId)).innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(and(eq(applications.userId, userId), inArray(applications.status,
      ["applied", "acknowledged", "interview", "offer", "hired", "rejected", "closed"])))
    .orderBy(desc(applications.updatedAt));
}

export async function getMyReferralRequests(userId: string) {
  const db = getDb();
  return db.select({ id: referralRequests.id, status: referralRequests.status, escrow: referralRequests.escrowStatus,
    feePaise: referralRequests.feePaise, points: referralRequests.paidWithPoints, expiresAt: referralRequests.expiresAt,
    createdAt: referralRequests.createdAt, title: jobs.title, company: companies.name, referrer: users.fullName })
    .from(referralRequests)
    .innerJoin(jobs, eq(jobs.id, referralRequests.jobId))
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .innerJoin(referrers, eq(referrers.id, referralRequests.referrerId))
    .innerJoin(users, eq(users.id, referrers.userId))
    .where(eq(referralRequests.candidateId, userId)).orderBy(desc(referralRequests.createdAt));
}

/** Options for the "request a referral" form at one company. */
export async function getReferralOptions(companySlug: string) {
  const db = getDb();
  const [company] = await db.select().from(companies).where(eq(companies.slug, companySlug)).limit(1);
  if (!company) return null;
  const openJobs = await db.select({ id: jobs.id, title: jobs.title, city: jobs.city }).from(jobs)
    .where(and(eq(jobs.companyId, company.id), eq(jobs.isOpen, true))).orderBy(sql`${jobs.postedAt} desc nulls last`, desc(jobs.createdAt));
  const refs = await db.select({ id: referrers.id, name: users.fullName, title: people.title, tier: referrers.tier,
    reliability: referrers.reliabilityScore, capacity: referrers.capacity, freeOnly: referrers.freeOnly,
    completed: referrers.completedCount, userId: referrers.userId })
    .from(referrers).innerJoin(users, eq(users.id, referrers.userId)).leftJoin(people, eq(people.id, referrers.personId))
    .where(and(eq(referrers.companyId, company.id), gt(referrers.workEmailVerifiedAt, verifiedSince())));
  const active = refs.length ? await db.select({ id: referralRequests.referrerId, n: count() }).from(referralRequests)
    .where(and(inArray(referralRequests.referrerId, refs.map((r) => r.id)), inArray(referralRequests.status, ["requested", "accepted"])))
    .groupBy(referralRequests.referrerId) : [];
  const activeBy = new Map(active.map((a) => [a.id, Number(a.n)]));
  return { company, jobs: openJobs, referrers: refs.map((r) => ({ ...r, slotsLeft: Math.max(0, r.capacity - (activeBy.get(r.id) ?? 0)) })) };
}

export async function getReferrerInbox(userId: string) {
  const db = getDb();
  const mine = await db.select({ id: referrers.id, company: companies.name, tier: referrers.tier, capacity: referrers.capacity,
    accepted: referrers.acceptedCount, completed: referrers.completedCount, verifiedAt: referrers.workEmailVerifiedAt })
    .from(referrers).innerJoin(companies, eq(companies.id, referrers.companyId)).where(eq(referrers.userId, userId));
  if (!mine.length) return null;
  const requests = await db.select({ id: referralRequests.id, status: referralRequests.status, note: referralRequests.note,
    feePaise: referralRequests.feePaise, points: referralRequests.paidWithPoints, expiresAt: referralRequests.expiresAt,
    candidate: users.fullName, title: jobs.title })
    .from(referralRequests).innerJoin(users, eq(users.id, referralRequests.candidateId)).innerJoin(jobs, eq(jobs.id, referralRequests.jobId))
    .where(inArray(referralRequests.referrerId, mine.map((m) => m.id))).orderBy(desc(referralRequests.createdAt));
  return { profiles: mine, requests };
}

export async function getRejectionPattern(userId: string) {
  const db = getDb();
  return db.select({ category: rejectionReasons.category, n: count() }).from(rejectionReasons)
    .innerJoin(applications, eq(applications.id, rejectionReasons.applicationId))
    .where(eq(applications.userId, userId)).groupBy(rejectionReasons.category).orderBy(desc(count()));
}

export async function getSentMessages(userId: string) {
  const { outreachMessages } = await import("@referorg/db");
  const db = getDb();
  const rows = await db.select({ id: outreachMessages.id, sentAt: outreachMessages.sentAt, count: outreachMessages.followUpCount,
    name: people.fullName, title: jobs.title })
    .from(outreachMessages).innerJoin(people, eq(people.id, outreachMessages.personId)).leftJoin(jobs, eq(jobs.id, outreachMessages.jobId))
    .where(and(eq(outreachMessages.userId, userId), eq(outreachMessages.status, "sent"))).orderBy(desc(outreachMessages.sentAt)).limit(20);
  const due = Date.now() - 5 * 864e5;
  return rows.map((r) => ({ ...r, sentAt: r.sentAt?.toISOString() ?? null, overdue: !!r.sentAt && r.sentAt.getTime() < due && r.count < 2 }));
}

/** Real reasons employers gave this candidate (never mixed up with AI estimates). */
export async function getEmployerReasons(userId: string) {
  const db = getDb();
  return db.select({ id: rejectionReasons.id, category: rejectionReasons.category, detail: rejectionReasons.detail,
    nearMiss: rejectionReasons.nearMiss, tags: rejectionReasons.tags, createdAt: rejectionReasons.createdAt, title: jobs.title, company: companies.name })
    .from(rejectionReasons)
    .innerJoin(applications, eq(applications.id, rejectionReasons.applicationId))
    .innerJoin(jobs, eq(jobs.id, applications.jobId)).innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(and(eq(applications.userId, userId), eq(rejectionReasons.source, "employer")))
    .orderBy(desc(rejectionReasons.createdAt)).limit(20);
}
