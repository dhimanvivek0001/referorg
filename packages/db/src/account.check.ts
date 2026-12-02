/** Checks data export and account deletion. Run on a freshly seeded TEST database: npm run check-account -w @referorg/db */
import { config } from "dotenv";
config({ path: "../../.env" });
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import {
  createDb, users, referrers, jobs, people, payments, referralRequests, candidateProfiles, applications, notifications, pointsLedger,
  createReferralRequest, ensureWelcomePoints, exportUserData, deleteAccount, markApplied,
} from "./index";

async function main() {
  const db = createDb();
  const [cand] = await db.select().from(users).where(eq(users.email, "candidate@example.com"));
  const [sneha] = await db.select().from(users).where(eq(users.email, "sneha@example.com"));
  const [ref] = await db.select().from(referrers).where(eq(referrers.userId, sneha.id));
  const [job] = await db.select().from(jobs).where(eq(jobs.companyId, ref.companyId)).limit(1);
  const [other] = await db.insert(users).values({ email: "other.cand@example.com", fullName: "Other Candidate" }).returning();
  await ensureWelcomePoints(db, other.id);

  // Some data to export and delete
  await db.insert(candidateProfiles).values({ userId: cand.id, headline: "Analyst", cvText: "SECRET CV TEXT" }).onConflictDoUpdate({ target: candidateProfiles.userId, set: { cvText: "SECRET CV TEXT" } });
  await markApplied(db, cand.id, job.id).catch(() => {});
  const sent = await createReferralRequest(db, { candidateId: cand.id, referrerId: ref.id, jobId: job.id, payWith: "fee", note: "please" });
  const received = await createReferralRequest(db, { candidateId: other.id, referrerId: ref.id, jobId: job.id, payWith: "points" });
  await db.insert(payments).values({ userId: cand.id, kind: "referral_fee", amountPaise: 19900, status: "captured", referralRequestId: sent.id });

  // Export: everything is there
  const data = await exportUserData(db, cand.id);
  assert.equal(data.account?.email, cand.email);
  assert.equal(data.profile?.cvText, "SECRET CV TEXT");
  assert.ok(data.applications.length >= 1);
  assert.equal(data.referralRequestsSent.length, 1);
  assert.equal(data.payments.length, 1);
  assert.ok(!("userId" in (data.profile ?? {})) || data.profile?.userId === undefined, "no internal ids");

  // Delete the candidate
  const r = await deleteAccount(db, cand.id);
  assert.equal(r.authUserId, cand.authUserId);
  const [gone] = await db.select().from(users).where(eq(users.id, cand.id));
  assert.equal(gone.fullName, "Deleted user");
  assert.ok(gone.email.startsWith("deleted+") && gone.authUserId === null);
  assert.equal((await db.select().from(candidateProfiles).where(eq(candidateProfiles.userId, cand.id))).length, 0, "CV erased");
  assert.equal((await db.select().from(applications).where(eq(applications.userId, cand.id))).length, 0, "applications erased");
  const [cancelled] = await db.select().from(referralRequests).where(eq(referralRequests.id, sent.id));
  assert.equal(cancelled.status, "refunded");
  assert.equal(cancelled.note, null, "their note erased");
  const [pay] = await db.select().from(payments).where(eq(payments.referralRequestId, sent.id));
  assert.ok(pay, "payment record kept for accounting");
  assert.ok(pay.refundRequestedAt, "their payment is refunded");
  assert.ok(JSON.stringify(await exportUserData(db, cand.id)).indexOf("SECRET CV TEXT") === -1);
  assert.equal(await deleteAccount(db, cand.id).then(() => "ok"), "ok", "deleting twice is harmless");

  // Delete the referrer: the other candidate is refunded and told; the map no longer shows them
  const [snehaPerson] = await db.select().from(people).where(eq(people.claimedByUserId, sneha.id));
  await deleteAccount(db, sneha.id);
  const [declined] = await db.select().from(referralRequests).where(eq(referralRequests.id, received.id));
  assert.equal(declined.status, "declined");
  const [back] = await db.select().from(pointsLedger).where(and(eq(pointsLedger.userId, other.id), eq(pointsLedger.reason, "referrer_left")));
  assert.ok(back && back.delta > 0, "points refunded");
  const [told] = await db.select().from(notifications).where(and(eq(notifications.userId, other.id), eq(notifications.kind, "refund")));
  assert.ok(told);
  if (snehaPerson) {
    const [p] = await db.select().from(people).where(eq(people.id, snehaPerson.id));
    assert.deepEqual([p.fullName, p.workEmail, p.hiddenFromMap], ["Former employee", null, true]);
  }
  const [offRef] = await db.select().from(referrers).where(eq(referrers.id, ref.id));
  assert.equal(offRef.workEmailVerifiedAt, null, "can't receive new requests");

  console.log("All account checks passed ✓ (export, erase personal data, refunds, payment records kept, referrer leaves cleanly)");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
