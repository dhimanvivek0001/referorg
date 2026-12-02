/**
 * The apply agents' brain. Runs in the background worker (every few minutes) and from the "Run now" button.
 *
 * Safety rules, in order:
 *  1. Stop means stop: the agent's status is re-read right before every write.
 *  2. Never more new jobs per day than the agent's daily limit.
 *  3. Never the same job twice (also enforced by a unique index in the database).
 *  4. Nothing is submitted anywhere: found jobs wait in "Waiting for your OK".
 */
import { randomUUID } from "node:crypto";
import { and, count, eq, gte, lt, notInArray, or, sql } from "drizzle-orm";
import {
  agents, applications, candidateProfiles, companies, expireStaleRequests, FOLLOW_UP_AFTER_DAYS, jobLocks, jobs, MAX_FOLLOW_UPS,
  expireUnpaidOrders, notify, outreachMessages, people, processRefunds, type Db,
} from "@referorg/db";
import { getClient, type LlmClient } from "./client";
import { getOrComputeFit, usedToday, DAILY_LIMITS } from "./runtime";

/** Words that describe seniority, not the job itself. "Data Analyst" should match on "data". */
const GENERIC = new Set(["analyst", "manager", "senior", "junior", "lead", "associate", "specialist", "executive", "intern", "and", "the", "for"]);

export function roleMatches(roleName: string, jobTitle: string) {
  const words = roleName.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  const key = words.filter((w) => !GENERIC.has(w));
  const need = key.length ? key : words;
  const title = jobTitle.toLowerCase();
  // Multi-word specific roles ("growth / gtm") match if any specific word appears.
  return key.length > 1 ? need.some((w) => title.includes(w)) : need.every((w) => title.includes(w));
}

export function cityMatches(cities: string[], jobCity: string | null) {
  if (!cities.length) return true;
  if (!jobCity) return false;
  const c = jobCity.toLowerCase();
  return cities.some((x) => x.toLowerCase() === c);
}

const MAX_SCORED_PER_RUN = 15; // caps AI cost per agent per run

export type AgentRunResult = { agentId: string; role: string; found: number; skipped: string | null };

/** Searches open jobs for each of the user's running agents and queues good matches for approval. */
export async function runAgentsForUser(db: Db, userId: string, client: LlmClient | null = getClient()): Promise<AgentRunResult[]> {
  const mine = await db.select().from(agents).where(and(eq(agents.userId, userId), eq(agents.status, "running")));
  if (!mine.length) return [];

  const [profile] = await db.select().from(candidateProfiles).where(eq(candidateProfiles.userId, userId)).limit(1);
  const cv = profile?.cvText ?? "";
  if (cv.length < 200) {
    await notify(db, {
      userId, kind: "needs_cv", dedupeKey: `needs_cv:${new Date().toISOString().slice(0, 10)}`, link: "/profile",
      title: "Your agents are waiting for your CV", body: "Add your CV in Profile so agents can score jobs and find good matches.",
    });
    return mine.map((a) => ({ agentId: a.id, role: a.roleName, found: 0, skipped: "no CV" }));
  }

  const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
  const results: AgentRunResult[] = [];

  for (const agent of mine) {
    // How many has this agent already queued today?
    const [{ n }] = await db.select({ n: count() }).from(applications)
      .where(and(eq(applications.agentId, agent.id), gte(applications.createdAt, startOfDay)));
    let room = agent.dailyLimit - Number(n);
    if (room <= 0) { results.push({ agentId: agent.id, role: agent.roleName, found: 0, skipped: "daily limit reached" }); continue; }

    const seen = db.select({ id: applications.jobId }).from(applications).where(eq(applications.userId, userId));
    const candidates = await db.select({ id: jobs.id, title: jobs.title, city: jobs.city, company: companies.name })
      .from(jobs).innerJoin(companies, eq(companies.id, jobs.companyId))
      .where(and(eq(jobs.isOpen, true), notInArray(jobs.id, seen)))
      .orderBy(sql`${jobs.postedAt} desc nulls last`).limit(200);

    const matching = candidates.filter((j) => roleMatches(agent.roleName, j.title) && cityMatches(agent.cities, j.city)).slice(0, MAX_SCORED_PER_RUN);
    let found = 0;

    for (const job of matching) {
      if (room <= 0) break;
      if (client && (await usedToday(db, userId, "fit")) >= DAILY_LIMITS.fit) break;
      const fit = await getOrComputeFit(db, userId, job.id, cv, client);
      if (fit.score < agent.minFit) continue;

      // Stop means stop: re-check right before writing.
      const [live] = await db.select({ status: agents.status }).from(agents).where(eq(agents.id, agent.id)).limit(1);
      if (live?.status !== "running") break;

      const inserted = await db.insert(applications).values({
        userId, jobId: job.id, agentId: agent.id, route: "direct", fitScore: fit.score, status: "awaiting_approval",
      }).onConflictDoNothing().returning({ id: applications.id });
      if (inserted.length) { found++; room--; }
    }

    await db.update(agents).set({ lastRunAt: new Date() }).where(eq(agents.id, agent.id));
    if (found > 0) {
      await notify(db, {
        userId, kind: "agent_found", dedupeKey: `agent_found:${agent.id}:${Date.now()}`, link: "/agents",
        title: `${agent.roleName} agent found ${found} new job${found > 1 ? "s" : ""}`,
        body: "They're waiting for your OK. Nothing is sent until you approve.",
      });
    }
    results.push({ agentId: agent.id, role: agent.roleName, found, skipped: null });
  }
  return results;
}

/** Reminds people to follow up on messages that got no reply, at most twice per person. */
export async function queueFollowUps(db: Db) {
  const due = new Date(Date.now() - FOLLOW_UP_AFTER_DAYS * 864e5);
  const rows = await db.select({ m: outreachMessages, name: people.fullName }).from(outreachMessages)
    .innerJoin(people, eq(people.id, outreachMessages.personId))
    .where(and(eq(outreachMessages.status, "sent"), lt(outreachMessages.sentAt, due), lt(outreachMessages.followUpCount, MAX_FOLLOW_UPS)));
  for (const { m, name } of rows) {
    await notify(db, {
      userId: m.userId, kind: "follow_up", dedupeKey: `follow_up:${m.id}:${m.followUpCount}`, link: "/home",
      title: `Follow up with ${name}?`, body: `No reply in ${FOLLOW_UP_AFTER_DAYS} days. A short, friendly nudge often works. Follow-up ${m.followUpCount + 1} of ${MAX_FOLLOW_UPS}.`,
    });
  }
  return rows.length;
}

/** Takes the named lease if it's free or expired. Returns a release function, or null if someone else holds it. */
export async function acquireLease(db: Db, name: string, minutes: number) {
  const holder = randomUUID();
  const until = new Date(Date.now() + minutes * 60_000);
  await db.insert(jobLocks).values({ name, holder: "nobody", lockedUntil: new Date(0) }).onConflictDoNothing();
  const got = await db.update(jobLocks).set({ holder, lockedUntil: until })
    .where(and(eq(jobLocks.name, name), or(lt(jobLocks.lockedUntil, new Date()), eq(jobLocks.holder, "nobody"))))
    .returning({ holder: jobLocks.holder });
  if (!got.length) return null;
  return async () => {
    await db.update(jobLocks).set({ holder: "nobody", lockedUntil: new Date(0) }).where(and(eq(jobLocks.name, name), eq(jobLocks.holder, holder)));
  };
}

/**
 * One full worker cycle: refunds, agents, follow-ups. Only one worker runs a cycle at a time (lease lock),
 * so you can safely run several worker copies when you have millions of users.
 */
export async function runCycle(db: Db, client: LlmClient | null = getClient()) {
  const release = await acquireLease(db, "worker-cycle", 10);
  if (!release) return { skipped: "another worker is running" as const };
  try {
    const expired = await expireStaleRequests(db);
    const owners = await db.selectDistinct({ userId: agents.userId }).from(agents).where(eq(agents.status, "running"));
    let found = 0;
    for (const { userId } of owners) {
      try {
        const r = await runAgentsForUser(db, userId, client);
        found += r.reduce((s, x) => s + x.found, 0);
      } catch (e) {
        console.error(`[worker] agents for user ${userId} failed:`, e); // one bad user never stops the rest
      }
    }
    const followUps = await queueFollowUps(db);
    // Money last: refunds for declined/expired requests, then tidy unfinished checkouts.
    const refunds = await processRefunds(db);
    await expireUnpaidOrders(db);
    return { expired, users: owners.length, found, followUps, refunds: refunds.done, refundsFailed: refunds.failed };
  } finally {
    await release();
  }
}
