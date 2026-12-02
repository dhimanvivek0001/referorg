import { and, asc, count, desc, eq, gte, inArray, sql } from "drizzle-orm";
import {
  agents, applications, companies, jobContacts, jobs, orgEdges, people, referrers,
} from "@referorg/db";
import { getDb } from "./db";
import type { CompanyMap, Contact, Route, TreeNode } from "../types";

const kindToHighlight: Record<string, TreeNode["highlight"]> = {
  role_recruiter: "role-recruiter",
  hiring_manager: "hiring-manager",
};

/** Placeholder outreach draft. Phase 4 replaces this with a Claude-written, CV-aware draft. */
function draftFor(name: string, kind: string, role: string, company: string) {
  const first = name.split(" ")[0];
  if (kind === "department_lead") return "Hold this one. Contact the recruiter and team first.";
  if (kind === "team_member")
    return `Hi ${first},\n\nI'm applying for the ${role} role on your team at ${company}.\n\nWould you be open to reviewing my CV for a referral?\n\nThanks`;
  if (kind === "hiring_manager")
    return `Hi ${first},\n\nI've applied for the ${role} role. I'd value 10 minutes to learn what the team is solving this year.\n\nThanks`;
  return `Hi ${first},\n\nI saw the ${role} role at ${company} and think my background fits well.\n\nCould I share my CV with you?\n\nThanks`;
}

/** Everything the Company Map page needs, for the company's first open job. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getCompanyMap(slug: string, jobId?: string): Promise<CompanyMap | null> {
  const db = getDb();
  const [company] = await db.select().from(companies).where(eq(companies.slug, slug)).limit(1);
  if (!company) return null;

  const [job] = await db.select().from(jobs)
    .where(and(eq(jobs.companyId, company.id), eq(jobs.isOpen, true)))
    // Prefer the job we've mapped people for, then the newest (jobs without a date go last).
    // The job the person clicked comes first; else the job we've mapped people for, then the newest.
    .orderBy(
      ...(jobId && UUID_RE.test(jobId) ? [desc(sql`${jobs.id} = ${jobId}`)] : []),
      desc(sql`exists (select 1 from job_contacts jc where jc.job_id = ${jobs.id})`), sql`${jobs.postedAt} desc nulls last`).limit(1);
  const otherJobs = await db.select({ id: jobs.id, title: jobs.title, city: jobs.city }).from(jobs)
    .where(and(eq(jobs.companyId, company.id), eq(jobs.isOpen, true)))
    .orderBy(sql`${jobs.postedAt} desc nulls last`).limit(13)
    .then((rows) => rows.filter((r) => r.id !== job?.id).slice(0, 12));

  const contactRows = job
    ? await db.select({ jc: jobContacts, p: people }).from(jobContacts)
        .innerJoin(people, eq(people.id, jobContacts.personId))
        .where(and(eq(jobContacts.jobId, job.id), eq(people.hiddenFromMap, false)))
        .orderBy(asc(jobContacts.rank))
    : [];

  const contacts: Contact[] = contactRows.map(({ jc, p }) => ({
    id: jc.id,
    name: p.fullName,
    role: p.title,
    why: jc.evidence,
    confidence: jc.confidence,
    channel: jc.kind === "team_member" ? "referral request" : p.emailVerified ? "verified work email" : "professional message",
    draft: draftFor(p.fullName, jc.kind, job!.title, company.name),
  }));

  // Routes in: recruiter (free) → referral from a verified employee → direct apply (always).
  const routes: Route[] = [];
  const recruiter = contactRows.find((r) => r.jc.kind === "role_recruiter");
  if (recruiter)
    routes.push({ id: "recruiter", kind: "free", label: `Route ${routes.length + 1} · Free`, title: "Message the assigned recruiter",
      detail: `${recruiter.p.fullName.split(" ")[0]} is linked to this role: ${recruiter.jc.evidence.toLowerCase()}.`, meta: recruiter.jc.confidence === "confirmed" ? "Confirmed" : "Likely" });

  const [{ n: referrerCount }] = await db.select({ n: count() }).from(referrers).where(eq(referrers.companyId, company.id));
  if (referrerCount > 0)
    routes.push({ id: "referral", kind: "paid", label: `Route ${routes.length + 1} · ₹${company.tier === "elite" ? 399 : company.tier === "premium" ? 199 : 99} or 150 pts`,
      title: "Referral from a verified employee", detail: "Paid only if they submit you. Refunded automatically after 7 days if not.", meta: `${referrerCount} verified referrer${referrerCount > 1 ? "s" : ""}` });

  if (job)
    routes.push({ id: "direct", kind: "free", label: `Route ${routes.length + 1} · Free`, title: "Apply direct on the official site",
      detail: "We tailor your CV to this job before you apply.", meta: job.closesAt ? `Closes ${job.closesAt.toDateString()}` : "Open now" });

  // Team tree from reporting lines (hidden people excluded).
  const edges = await db.select().from(orgEdges).where(eq(orgEdges.companyId, company.id));
  const ids = [...new Set(edges.flatMap((e) => [e.managerPersonId, e.reportPersonId]))];
  const ppl = ids.length ? await db.select().from(people).where(and(inArray(people.id, ids), eq(people.hiddenFromMap, false))) : [];
  const byId = new Map(ppl.map((p) => [p.id, p]));
  const kindByPerson = new Map(contactRows.map((r) => [r.p.id, r.jc.kind]));
  const reports = new Set(edges.map((e) => e.reportPersonId));

  const build = (pid: string, inferred = false): TreeNode | null => {
    const p = byId.get(pid);
    if (!p) return null;
    const kids = edges.filter((e) => e.managerPersonId === pid)
      .map((e) => build(e.reportPersonId, e.confidence !== "confirmed"))
      .filter((n): n is TreeNode => Boolean(n));
    return { name: p.fullName, title: p.title, inferred, highlight: kindToHighlight[kindByPerson.get(pid) ?? ""], children: kids };
  };
  const roots = ppl.filter((p) => !reports.has(p.id));
  const tree = roots.map((r) => ({ label: r.department ?? "Team", root: build(r.id)! })).filter((t) => t.root);

  return {
    slug: company.slug,
    company: company.name,
    role: job?.title ?? "No open role mapped yet",
    city: job?.city ?? company.hqCity ?? "",
    workMode: job?.workMode ?? "",
    postedDaysAgo: job?.postedAt ? Math.max(0, Math.round((Date.now() - job.postedAt.getTime()) / 864e5)) : 0,
    jobId: job?.id ?? null,
    applyUrl: job?.applyUrl ?? null,
    otherJobs,
    fitScore: null,
    routes,
    contacts,
    tree,
  };
}

/** Agents, their progress today, the approval queue and headline stats for one user. */
export async function getAgentsDashboard(userId: string) {
  const db = getDb();
  const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
  const weekAgo = new Date(Date.now() - 7 * 864e5);

  const myAgents = await db.select().from(agents).where(eq(agents.userId, userId)).orderBy(asc(agents.createdAt));

  const todayCounts = await db.select({ agentId: applications.agentId, n: count() }).from(applications)
    .where(and(eq(applications.userId, userId), eq(applications.status, "applied"), gte(applications.appliedAt, startOfDay)))
    .groupBy(applications.agentId);
  const today = new Map(todayCounts.map((r) => [r.agentId, Number(r.n)]));

  const queue = await db.select({
    id: applications.id, fit: applications.fitScore, agentId: applications.agentId,
    title: jobs.title, company: companies.name,
  }).from(applications)
    .innerJoin(jobs, eq(jobs.id, applications.jobId))
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(and(eq(applications.userId, userId), eq(applications.status, "awaiting_approval")))
    .orderBy(desc(applications.fitScore));

  const [{ n: appliedWeek }] = await db.select({ n: count() }).from(applications)
    .where(and(eq(applications.userId, userId), eq(applications.status, "applied"), gte(applications.appliedAt, weekAgo)));
  const [{ n: interviews }] = await db.select({ n: count() }).from(applications)
    .where(and(eq(applications.userId, userId), inArray(applications.status, ["interview", "offer", "hired"])));

  return {
    agents: myAgents.map((a) => ({
      id: a.id, role: a.roleName, where: a.cities.join(", ") || "Anywhere", mode: a.mode, minFit: a.minFit,
      dailyLimit: a.dailyLimit, appliedToday: today.get(a.id) ?? 0, status: a.status,
    })),
    queue: queue.map((q) => ({ id: q.id, title: q.title, company: q.company, agentId: q.agentId ?? "", fit: q.fit ?? 0 })),
    stats: { appliedWeek: Number(appliedWeek), interviews: Number(interviews) },
  };
}
