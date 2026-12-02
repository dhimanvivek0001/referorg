/** Checks the business rules against a real database. Run: npm run check -w @referorg/db (uses seed data). */
import { config } from "dotenv";
config({ path: "../../.env" });
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import {
  createDb, users, referrers, jobs, companies, referralRequests, applications,
  ensureWelcomePoints, pointsBalance, createReferralRequest, referrerRespond, expireStaleRequests,
  estimateRejection, createAgent, RuleError, REFERRAL_POINTS_COST, WELCOME_POINTS,
} from "./index";

async function main() {
  const db = createDb();
  const [cand] = await db.select().from(users).where(eq(users.email, "candidate@example.com"));
  const [sneha] = await db.select().from(users).where(eq(users.email, "sneha@example.com"));
  const [ref] = await db.select().from(referrers).where(eq(referrers.userId, sneha.id));
  const [acme] = await db.select().from(companies).where(eq(companies.slug, "acme-fintech"));
  const [job] = await db.select().from(jobs).where(eq(jobs.slug, "data-analyst-payments"));

  await ensureWelcomePoints(db, cand.id);
  await ensureWelcomePoints(db, cand.id); // must not double-grant
  assert.equal(await pointsBalance(db, cand.id), WELCOME_POINTS, "welcome points granted once");

  // Pay with points → balance drops; duplicate request refused
  const r1 = await createReferralRequest(db, { candidateId: cand.id, referrerId: ref.id, jobId: job.id, payWith: "points" });
  assert.equal(await pointsBalance(db, cand.id), WELCOME_POINTS - REFERRAL_POINTS_COST);
  await assert.rejects(createReferralRequest(db, { candidateId: cand.id, referrerId: ref.id, jobId: job.id, payWith: "points" }), RuleError);

  // Self-referral refused
  await assert.rejects(createReferralRequest(db, { candidateId: sneha.id, referrerId: ref.id, jobId: job.id, payWith: "fee" }), /yourself/);

  // Decline → points refunded
  await referrerRespond(db, { referrerUserId: sneha.id, requestId: r1.id, action: "decline" });
  assert.equal(await pointsBalance(db, cand.id), WELCOME_POINTS, "refunded after decline");

  // Fee route → held; accept → submit → released and application created
  const r2 = await createReferralRequest(db, { candidateId: cand.id, referrerId: ref.id, jobId: job.id, payWith: "fee" });
  assert.equal(r2.feePaise, 19900); assert.equal(r2.escrowStatus, "held");
  await assert.rejects(referrerRespond(db, { referrerUserId: sneha.id, requestId: r2.id, action: "submit" }), /Accept/);
  await assert.rejects(referrerRespond(db, { referrerUserId: cand.id, requestId: r2.id, action: "accept" }), /not found/); // not their request
  await referrerRespond(db, { referrerUserId: sneha.id, requestId: r2.id, action: "accept" });
  await referrerRespond(db, { referrerUserId: sneha.id, requestId: r2.id, action: "submit" });
  const [after] = await db.select().from(referralRequests).where(eq(referralRequests.id, r2.id));
  assert.equal(after.status, "submitted"); assert.equal(after.escrowStatus, "released");
  const apps = await db.select().from(applications).where(eq(applications.jobId, job.id));
  assert.ok(apps.some((a) => a.userId === cand.id && a.route === "referral"), "referral shows in tracker");

  // Expiry refunds points
  const other = await db.insert(jobs).values({ companyId: acme.id, slug: `tmp-${Date.now()}`, title: "Temp", source: "test" }).returning();
  const r3 = await createReferralRequest(db, { candidateId: cand.id, referrerId: ref.id, jobId: other[0].id, payWith: "points" });
  await db.update(referralRequests).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(referralRequests.id, r3.id));
  assert.ok((await expireStaleRequests(db)) >= 1);
  assert.equal(await pointsBalance(db, cand.id), WELCOME_POINTS, "refunded after expiry");

  // Decoder + agent rules
  assert.equal(estimateRejection("Unfortunately the position has been filled internally").category, "role_status");
  assert.equal(estimateRejection("we are looking for someone with more years of experience").category, "experience_level");
  assert.equal(estimateRejection("We regret to inform you we will not move forward").category, "stronger_shortlist");
  await assert.rejects(createAgent(db, cand.id, { roleName: "X", cities: [], minFit: 80, dailyLimit: 3, mode: "auto" }), RuleError);

  console.log("All business-rule checks passed ✓");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
