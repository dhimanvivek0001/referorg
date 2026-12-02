/** Checks referral payments with a fake Razorpay (no internet, no money). Run on a freshly seeded TEST database:
 *  npm run db:seed && npm run check-payments -w @referorg/db */
import { config } from "dotenv";
config({ path: "../../.env" });
process.env.RAZORPAY_KEY_ID = "rzp_test_fake";
process.env.RAZORPAY_KEY_SECRET = "test_secret";
process.env.RAZORPAY_WEBHOOK_SECRET = "hook_secret";

import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { and, eq } from "drizzle-orm";
import {
  createDb, users, referrers, jobs, payments, referralRequests, notifications,
  startReferralPayment, completeReferralPayment, processRefunds, referrerRespond, expireStaleRequests, createReferralRequest,
  referrerEarnings, markPayoutPaid, verifyPaymentSignature, verifyWebhookSignature, RazorpayError, FEE_PAISE_BY_TIER,
  REFERRER_SHARE_PERCENT, type RazorpayApi,
} from "./index";

const calls = { orders: 0, refunds: [] as string[] };
let nextRefundError: Error | null = null;
const fake: RazorpayApi = {
  createOrder: async ({ amountPaise }) => ({ id: `order_${++calls.orders}`, amount: amountPaise }),
  refund: async ({ paymentId }) => {
    if (nextRefundError) { const e = nextRefundError; nextRefundError = null; throw e; }
    calls.refunds.push(paymentId);
    return { id: `rfnd_${calls.refunds.length}` };
  },
};

async function main() {
  // Signatures
  const sig = createHmac("sha256", "test_secret").update("order_A|pay_A").digest("hex");
  assert.ok(verifyPaymentSignature("order_A", "pay_A", sig));
  assert.ok(!verifyPaymentSignature("order_A", "pay_B", sig), "tampered payment id is rejected");
  assert.ok(!verifyPaymentSignature("order_A", "pay_A", "nonsense"));
  const body = '{"event":"payment.captured"}';
  assert.ok(verifyWebhookSignature(body, createHmac("sha256", "hook_secret").update(body).digest("hex")));
  assert.ok(!verifyWebhookSignature(body + " ", createHmac("sha256", "hook_secret").update(body).digest("hex")));

  const db = createDb();
  const [cand] = await db.select().from(users).where(eq(users.email, "candidate@example.com"));
  const [sneha] = await db.select().from(users).where(eq(users.email, "sneha@example.com"));
  const [ref] = await db.select().from(referrers).where(eq(referrers.userId, sneha.id));
  await db.insert(jobs).values({ companyId: ref.companyId, slug: "payments-check-job", title: "Analytics Engineer", source: "test" }).onConflictDoNothing();
  const acmeJobs = await db.select().from(jobs).where(and(eq(jobs.companyId, ref.companyId), eq(jobs.isOpen, true)));
  const [jobA, jobB, jobC] = acmeJobs;
  assert.ok(jobC, "needs 3 open jobs at the sample company");
  const fee = FEE_PAISE_BY_TIER.premium;

  // With Razorpay on, a fee can't skip payment
  await assert.rejects(createReferralRequest(db, { candidateId: cand.id, referrerId: ref.id, jobId: jobA.id, payWith: "fee" }), /complete the payment/);

  // 1. Order → pay → request held
  const o = await startReferralPayment(db, { candidateId: cand.id, referrerId: ref.id, jobId: jobA.id, note: "hi" }, fake);
  assert.equal(o.amountPaise, fee);
  const [both1, both2] = await Promise.all([ // browser and webhook arrive together
    completeReferralPayment(db, { orderId: o.orderId, providerPaymentId: "pay_1" }),
    completeReferralPayment(db, { orderId: o.orderId, providerPaymentId: "pay_1" }),
  ]);
  const created = [both1, both2].filter((r) => r.state === "created");
  assert.equal(created.length, 1, "only one request even if confirmed twice at once");
  const reqs = await db.select().from(referralRequests).where(and(eq(referralRequests.candidateId, cand.id), eq(referralRequests.jobId, jobA.id)));
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].escrowStatus, "held");
  assert.equal(reqs[0].feePaise, fee);

  // 2. Referrer declines → refund queued → worker sends it once
  await referrerRespond(db, { referrerUserId: sneha.id, requestId: reqs[0].id, action: "decline" });
  let r = await processRefunds(db, fake);
  assert.deepEqual([r.done, calls.refunds], [1, ["pay_1"]]);
  r = await processRefunds(db, fake);
  assert.equal(calls.refunds.length, 1, "never refunded twice");
  const [p1] = await db.select().from(payments).where(eq(payments.providerPaymentId, "pay_1"));
  assert.equal(p1.status, "refunded");

  // 3. Paid → accepted → submitted → payout recorded (70%)
  const o2 = await startReferralPayment(db, { candidateId: cand.id, referrerId: ref.id, jobId: jobB.id }, fake);
  const c2 = await completeReferralPayment(db, { orderId: o2.orderId, providerPaymentId: "pay_2" });
  assert.equal(c2.state, "created");
  const reqId = (c2 as { requestId: string }).requestId;
  await referrerRespond(db, { referrerUserId: sneha.id, requestId: reqId, action: "accept" });
  await referrerRespond(db, { referrerUserId: sneha.id, requestId: reqId, action: "submit" });
  const share = Math.floor((fee * REFERRER_SHARE_PERCENT) / 100);
  let e = await referrerEarnings(db, sneha.id);
  assert.equal(e.owedPaise, share);
  const [payout] = await db.select().from(payments).where(and(eq(payments.referralRequestId, reqId), eq(payments.kind, "payout")));
  assert.ok(await markPayoutPaid(db, payout.id));
  assert.ok(!(await markPayoutPaid(db, payout.id)), "can't mark paid twice");
  e = await referrerEarnings(db, sneha.id);
  assert.deepEqual(e, { owedPaise: 0, paidPaise: share });
  await processRefunds(db, fake);
  assert.equal(calls.refunds.length, 1, "released money is never refunded");

  // 4. Referrer fills up while the candidate is paying → automatic refund + notice
  const o3 = await startReferralPayment(db, { candidateId: cand.id, referrerId: ref.id, jobId: jobC.id }, fake);
  await db.update(referrers).set({ capacity: 0 }).where(eq(referrers.id, ref.id));
  const c3 = await completeReferralPayment(db, { orderId: o3.orderId, providerPaymentId: "pay_3" });
  assert.equal(c3.state, "refunding");
  await db.update(referrers).set({ capacity: 5 }).where(eq(referrers.id, ref.id));
  const [note] = await db.select().from(notifications).where(and(eq(notifications.userId, cand.id), eq(notifications.kind, "refund")));
  assert.ok(note, "candidate is told about the refund");
  // Razorpay says it's already refunded (e.g. we crashed after refunding) → just recorded
  nextRefundError = new RazorpayError("The payment has been fully refunded already", 400);
  r = await processRefunds(db, fake);
  assert.equal(r.done, 1);
  const [p3] = await db.select().from(payments).where(eq(payments.providerPaymentId, "pay_3"));
  assert.equal(p3.status, "refunded");

  // 5. Nobody acts for 7 days → expired → refund queued and sent
  const o4 = await startReferralPayment(db, { candidateId: cand.id, referrerId: ref.id, jobId: jobC.id }, fake);
  const c4 = await completeReferralPayment(db, { orderId: o4.orderId, providerPaymentId: "pay_4" });
  await db.update(referralRequests).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(referralRequests.id, (c4 as { requestId: string }).requestId));
  await expireStaleRequests(db);
  // A temporary Razorpay error is retried next cycle
  nextRefundError = new RazorpayError("Server busy", 503);
  r = await processRefunds(db, fake);
  assert.equal(r.failed, 1);
  r = await processRefunds(db, fake);
  assert.equal(r.done, 1);
  assert.deepEqual(calls.refunds, ["pay_1", "pay_4"]);

  // 6. A payment can only be used once
  await assert.rejects(createReferralRequest(db, { candidateId: cand.id, referrerId: ref.id, jobId: jobC.id, payWith: "fee", paymentId: p3.id }), /already used/);

  console.log("All payment checks passed ✓ (signatures, pay once, double confirm, decline/expiry refunds, retry, no double refund, payouts, capacity race)");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
