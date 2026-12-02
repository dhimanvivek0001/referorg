/** Checks the employer side. Run on a freshly seeded TEST database: npm run db:seed && npm run check-employer -w @referorg/db */
import { config } from "dotenv";
config({ path: "../../.env" });
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import {
  createDb, users, companies, jobs, applications, candidateProfiles, notifications, rejectionReasons,
  startWorkEmailVerification, confirmWorkEmail, employerCompanies, employerPipeline, employerReject, employerSetStatus,
  nearMissPool, requestIntro, respondIntro, companyIntros, myIntroRequests,
} from "./index";

async function main() {
  const db = createDb();
  const [cand] = await db.select().from(users).where(eq(users.email, "candidate@example.com"));
  const [acme] = await db.select().from(companies).where(eq(companies.slug, "acme-fintech"));
  const [job] = await db.select().from(jobs).where(eq(jobs.companyId, acme.id)).limit(1);
  const [hr] = await db.insert(users).values({ email: "hr.test@gmail.com", fullName: "Hina HR" }).returning();
  const [outsider] = await db.insert(users).values({ email: "outsider.test@gmail.com", fullName: "Out Sider" }).returning();

  // Only hiring titles can get employer access
  await assert.rejects(startWorkEmailVerification(db, { userId: hr.id, email: "hina@acme.example", jobTitle: "Data Analyst", purpose: "employer" }), /recruiters, HR and hiring managers/);
  const v = await startWorkEmailVerification(db, { userId: hr.id, email: "hina@acme.example", jobTitle: "Talent Acquisition Lead", purpose: "employer" });
  const done = await confirmWorkEmail(db, { userId: hr.id, verificationId: v.verificationId, code: v.code });
  assert.equal(done.purpose, "employer");
  assert.deepEqual((await employerCompanies(db, hr.id)).map((c) => c.slug), ["acme-fintech"]);

  // Pipeline shows applied candidates only (never the private agent queue)
  await db.insert(applications).values({ userId: cand.id, jobId: job.id, route: "referral", status: "applied", appliedAt: new Date() })
    .onConflictDoUpdate({ target: [applications.userId, applications.jobId], set: { status: "applied", route: "referral", appliedAt: new Date() } });
  const pipe = await employerPipeline(db, hr.id, acme.id);
  assert.ok(pipe.every((p) => p.status !== "awaiting_approval" && p.status !== "queued"), "private queue never shown");
  const app = pipe.find((p) => p.candidate === cand.fullName && p.jobTitle === job.title)!;
  assert.ok(app, "applied candidate is visible");
  await assert.rejects(employerPipeline(db, outsider.id, acme.id), /not verified/);

  // Move forward, then reject with a reason + near miss
  await employerSetStatus(db, { employerUserId: hr.id, applicationId: app.id, status: "interview" });
  await assert.rejects(employerReject(db, { employerUserId: outsider.id, applicationId: app.id, category: "skills_gap", tags: ["tools"] }), /not verified/);
  // Tags: at least 1, at most 3, and only from inside the chosen broad reason
  await assert.rejects(employerReject(db, { employerUserId: hr.id, applicationId: app.id, category: "skills_gap", tags: [] }), /at least one/);
  await assert.rejects(employerReject(db, { employerUserId: hr.id, applicationId: app.id, category: "skills_gap", tags: ["tools", "notice_period"] }), /don't belong/);
  await assert.rejects(employerReject(db, { employerUserId: hr.id, applicationId: app.id, category: "skills_gap", tags: ["tools", "technical_depth", "qualification", "communication"] }), /up to 3/);
  await employerReject(db, { employerUserId: hr.id, applicationId: app.id, category: "stronger_shortlist", tags: ["close_call", "more_relevant", "close_call"], detail: "Close call", nearMiss: true });
  await assert.rejects(employerReject(db, { employerUserId: hr.id, applicationId: app.id, category: "salary", tags: ["above_budget"] }), /already sent/);
  const [saved] = await db.select().from(rejectionReasons).where(eq(rejectionReasons.applicationId, app.id));
  assert.deepEqual(saved.tags, ["close_call", "more_relevant"], "tags saved once each, in order");
  await assert.rejects(employerSetStatus(db, { employerUserId: hr.id, applicationId: app.id, status: "offer" }), /already closed/);
  const [a] = await db.select().from(applications).where(eq(applications.id, app.id));
  assert.deepEqual([a.status, a.statusSource], ["rejected", "confirmed"]);
  const [n] = await db.select().from(notifications).where(and(eq(notifications.userId, cand.id), eq(notifications.kind, "rejection_reason")));
  assert.match(n.title, /Competition \(Very close call, Another candidate was more relevant\)/);

  // Pool: only opted-in people, and no names
  await db.insert(candidateProfiles).values({ userId: cand.id }).onConflictDoNothing();
  await db.update(candidateProfiles).set({ openToPool: false }).where(eq(candidateProfiles.userId, cand.id));
  assert.equal((await nearMissPool(db, hr.id, acme.id)).length, 0, "not opted in → hidden");
  await db.update(candidateProfiles).set({ openToPool: true }).where(eq(candidateProfiles.userId, cand.id));
  const pool = await nearMissPool(db, hr.id, acme.id);
  assert.equal(pool.length, 1);
  assert.ok(!JSON.stringify(pool).includes(cand.fullName) && !JSON.stringify(pool).includes(cand.email), "no name or email in the pool");
  assert.deepEqual(pool[0].categories, ["Competition"]);

  // Intros: short message refused, one per company, name revealed only after accepting
  await assert.rejects(requestIntro(db, { employerUserId: hr.id, companyId: acme.id, candidateId: cand.id, message: "hi" }), /short message/);
  const intro = await requestIntro(db, { employerUserId: hr.id, companyId: acme.id, candidateId: cand.id, message: "We have a Product Analyst role opening next month that fits you well." });
  await assert.rejects(requestIntro(db, { employerUserId: hr.id, companyId: acme.id, candidateId: cand.id, message: "Second try at the same person, should be refused." }), /already asked/);
  assert.equal((await companyIntros(db, hr.id, acme.id))[0].email, null, "hidden before accepting");
  assert.equal((await myIntroRequests(db, cand.id))[0].company, acme.name);
  await assert.rejects(respondIntro(db, { candidateId: outsider.id, introId: intro.id, accept: true }), /already answered/);
  await respondIntro(db, { candidateId: cand.id, introId: intro.id, accept: true });
  assert.equal((await companyIntros(db, hr.id, acme.id))[0].email, cand.email, "visible after accepting");
  await assert.rejects(respondIntro(db, { candidateId: cand.id, introId: intro.id, accept: false }), /already answered/);

  // Opting out removes them from the pool
  await db.update(candidateProfiles).set({ openToPool: false }).where(eq(candidateProfiles.userId, cand.id));
  assert.equal((await nearMissPool(db, hr.id, acme.id)).length, 0);

  await db.delete(users).where(eq(users.id, hr.id));
  await db.delete(users).where(eq(users.id, outsider.id));
  console.log("All employer checks passed ✓ (hiring-title access, private queue hidden, one-click reasons, near-miss pool privacy, intros)");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
