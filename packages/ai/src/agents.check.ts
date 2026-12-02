/** Checks the agent runner, locks and follow-ups against a real (test) database. Uses a fake AI: costs nothing. */
import { config } from "dotenv";
config({ path: "../../.env" });
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import {
  agents, applications, candidateProfiles, createDb, markMessageSent, notifications, outreachMessages, people, updateMessage, users,
} from "@referorg/db";
import type { LlmClient } from "./client";
import { acquireLease, cityMatches, queueFollowUps, roleMatches, runAgentsForUser, runCycle } from "./agents";

const fakeFit = (score: number): LlmClient => ({ messages: { create: async (args) => ({
  content: [{ type: "tool_use", name: (args.tools as any)[0].name, input: { score, summary: "ok", strengths: [], gaps: [], missing_keywords: [] } }],
  usage: { input_tokens: 10, output_tokens: 5 } }) } });

async function main() {
  // Matching rules
  assert.ok(roleMatches("Data Analyst", "Data Analyst, Payments"));
  assert.ok(roleMatches("Data Analyst", "Business Data Analyst"));
  assert.ok(!roleMatches("Data Analyst", "Growth Analyst"));
  assert.ok(roleMatches("Marketing Analyst", "Product Marketing Analyst"));
  assert.ok(roleMatches("Growth / GTM", "Growth Analyst"));
  assert.ok(cityMatches([], null) && cityMatches(["Pune"], "pune") && !cityMatches(["Pune"], "Remote"));

  const db = createDb();
  const [u] = await db.select().from(users).where(eq(users.email, "candidate@example.com"));
  const myAgents = await db.select().from(agents).where(eq(agents.userId, u.id));
  const dataAgent = myAgents.find((a) => a.roleName === "Data Analyst")!;

  // 1. No CV → nothing queued, one reminder
  await db.delete(candidateProfiles).where(eq(candidateProfiles.userId, u.id));
  let r = await runAgentsForUser(db, u.id, fakeFit(95));
  assert.ok(r.every((x) => x.found === 0 && x.skipped === "no CV"));
  await runAgentsForUser(db, u.id, fakeFit(95));
  const cvNotes = await db.select().from(notifications).where(and(eq(notifications.userId, u.id), eq(notifications.kind, "needs_cv")));
  assert.equal(cvNotes.length, 1, "needs-CV reminder not duplicated");

  // 2. Low fit → not queued
  const cv = "Analyst with 3+ years in B2B SaaS. ".repeat(10) + "SQL, Python, pandas, Power BI, dbt, payments reconciliation, stakeholder communication.";
  await db.insert(candidateProfiles).values({ userId: u.id, cvText: cv });
  r = await runAgentsForUser(db, u.id, fakeFit(50));
  assert.equal(r.find((x) => x.agentId === dataAgent.id)?.found, 0, "low fit ignored");

  // 3. Good fit → queued once, with a notification; re-run adds nothing
  await db.execute(`delete from job_fits where user_id = '${u.id}'` as any);
  r = await runAgentsForUser(db, u.id, fakeFit(90));
  const found = r.find((x) => x.agentId === dataAgent.id)!.found;
  assert.ok(found >= 1, `data agent found ${found}`);
  const queued = await db.select().from(applications).where(and(eq(applications.agentId, dataAgent.id), eq(applications.status, "awaiting_approval")));
  assert.ok(queued.some((a) => a.fitScore === 90));
  r = await runAgentsForUser(db, u.id, fakeFit(90));
  assert.equal(r.reduce((s, x) => s + x.found, 0), 0, "no duplicates on re-run");

  // 4. Stopped agents do nothing
  await db.update(agents).set({ status: "stopped" }).where(eq(agents.userId, u.id));
  assert.deepEqual(await runAgentsForUser(db, u.id, fakeFit(99)), []);
  await db.update(agents).set({ status: "running" }).where(eq(agents.id, dataAgent.id));

  // 5. Daily limit
  await db.update(agents).set({ dailyLimit: 1 }).where(eq(agents.id, dataAgent.id));
  r = await runAgentsForUser(db, u.id, fakeFit(99));
  assert.equal(r[0].skipped, "daily limit reached");

  // 6. Only one worker cycle at a time; a crashed holder's lease expires
  const release = await acquireLease(db, "worker-cycle", 10);
  assert.ok(release);
  assert.deepEqual(await runCycle(db, fakeFit(90)), { skipped: "another worker is running" });
  await release!();
  const cycle = await runCycle(db, fakeFit(90));
  assert.ok(!("skipped" in cycle), "cycle runs once lock is free");
  await db.execute(`update job_locks set holder = 'crashed', locked_until = now() - interval '1 minute' where name = 'worker-cycle'` as any);
  assert.ok(!("skipped" in (await runCycle(db, fakeFit(90)))), "expired lease is taken over");

  // 7. Follow-ups: reminder after 5 days, never duplicated, max 2
  const [priya] = await db.select().from(people).where(eq(people.fullName, "Priya Nair"));
  const m = await markMessageSent(db, { userId: u.id, personId: priya.id, jobId: null, channel: "manual", body: "Hi Priya" });
  assert.equal(await queueFollowUps(db) >= 0, true);
  await db.update(outreachMessages).set({ sentAt: new Date(Date.now() - 6 * 864e5) }).where(eq(outreachMessages.id, m.id));
  await queueFollowUps(db); await queueFollowUps(db);
  const fu = await db.select().from(notifications).where(and(eq(notifications.userId, u.id), eq(notifications.kind, "follow_up")));
  assert.equal(fu.length, 1, "one reminder, not two");
  await updateMessage(db, u.id, m.id, "followed_up");
  await updateMessage(db, u.id, m.id, "followed_up");
  await assert.rejects(updateMessage(db, u.id, m.id, "followed_up"), /twice/);

  console.log("All worker checks passed ✓ (matching, no-CV, fit threshold, no duplicates, stop, daily limit, lease lock, follow-ups)");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
