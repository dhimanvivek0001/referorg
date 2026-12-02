/**
 * Referral fees with Razorpay.
 *
 *  1. startReferralPayment: checks every referral rule first, then creates a Razorpay order (nothing is charged yet).
 *  2. The candidate pays in Razorpay Checkout (in the browser).
 *  3. completeReferralPayment: called by the browser AND by the Razorpay webhook. Safe to run twice: the first one wins.
 *     It creates the referral request with the money "held". If the request can no longer be made
 *     (e.g. the referrer filled up meanwhile), the payment is queued for a full refund.
 *  4. Decline/expiry → refund queued. The worker sends queued refunds to Razorpay (processRefunds).
 *  5. Referrer submits → money "released": a payout row records what we owe the referrer (REFERRER_SHARE_PERCENT).
 *
 * Without Razorpay keys (local development) fees are recorded as "held" with no real money, as before.
 */
import { and, eq, isNotNull, isNull, lt, sum } from "drizzle-orm";
import type { Db } from "./index";
import { payments, referralRequests, users } from "./schema";
import { checkReferralRequest, createReferralRequest, notify, RuleError } from "./services";
import { razorpay, RazorpayError, type RazorpayApi } from "./razorpay";

export const REFERRER_SHARE_PERCENT = 70;
export const ORDER_TTL_MINUTES = 30;

type Intent = { referrerId: string; jobId: string; note?: string };

/** Step 1. Returns what the browser needs to open Razorpay Checkout. */
export async function startReferralPayment(db: Db, input: Intent & { candidateId: string }, api: RazorpayApi = razorpay) {
  const { feePaise } = await checkReferralRequest(db, { ...input, payWith: "fee" });
  if (feePaise <= 0) throw new RuleError("This referrer helps for free. No payment needed.");

  const [p] = await db.insert(payments).values({
    userId: input.candidateId, kind: "referral_fee", amountPaise: feePaise, status: "created",
    meta: { referrerId: input.referrerId, jobId: input.jobId, note: input.note?.slice(0, 1000) ?? "" },
  }).returning({ id: payments.id });

  try {
    const order = await api.createOrder({ amountPaise: feePaise, receipt: `ref_${p.id}`, notes: { payment_id: p.id, kind: "referral_fee" } });
    if (order.amount !== feePaise) throw new Error("Order amount mismatch");
    await db.update(payments).set({ providerOrderId: order.id, updatedAt: new Date() }).where(eq(payments.id, p.id));
    return { paymentId: p.id, orderId: order.id, amountPaise: feePaise };
  } catch (e) {
    await db.update(payments).set({ status: "failed", updatedAt: new Date() }).where(eq(payments.id, p.id));
    if (e instanceof RazorpayError) throw new RuleError("Payments are temporarily unavailable. Please try again or use points.");
    throw e;
  }
}

export type CompleteResult =
  | { state: "created"; requestId: string }
  | { state: "already_done"; requestId: string | null }
  | { state: "refunding"; reason: string };

/** Step 3. `paymentId` is Razorpay's payment id (pay_…). Call only after the signature is verified. */
export async function completeReferralPayment(db: Db, input: { orderId: string; providerPaymentId: string }): Promise<CompleteResult> {
  const result = await db.transaction(async (tx) => {
    // Lock the row so the browser callback and the webhook can't both create a request.
    const [p] = await tx.select().from(payments).where(eq(payments.providerOrderId, input.orderId)).for("update");
    if (!p) throw new RuleError("Payment not found.");
    if (p.status === "captured" || p.status === "refunded") return { state: "already_done", requestId: p.referralRequestId } as CompleteResult;
    if (p.kind !== "referral_fee") throw new RuleError("Unexpected payment type.");

    const now = new Date();
    await tx.update(payments).set({ status: "captured", providerPaymentId: input.providerPaymentId, updatedAt: now }).where(eq(payments.id, p.id));
    const meta = (p.meta ?? {}) as Intent;
    try {
      // Savepoint: if the rules fail now, the request is rolled back but the payment record stays.
      const req = await tx.transaction((sp) => createReferralRequest(sp as unknown as Db, {
        candidateId: p.userId, referrerId: meta.referrerId, jobId: meta.jobId, note: meta.note, payWith: "fee", paymentId: p.id,
      }));
      return { state: "created", requestId: req.id } as CompleteResult;
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
      await tx.update(payments).set({ refundRequestedAt: now, updatedAt: now }).where(eq(payments.id, p.id));
      await notify(tx as unknown as Db, {
        userId: p.userId, kind: "refund", dedupeKey: `payrefund:${p.id}`, link: "/referrals",
        title: "Payment received, but the request couldn't be sent: full refund started",
        body: `${e.message} Your money is on its way back (usually 5–7 working days).`,
      });
      return { state: "refunding", reason: e.message } as CompleteResult;
    }
  });
  return result;
}

/** Payments the candidate never finished (closed Checkout) are marked failed after a while. Keeps the table tidy. */
export async function expireUnpaidOrders(db: Db) {
  const cutoff = new Date(Date.now() - ORDER_TTL_MINUTES * 60_000 * 4);
  const rows = await db.update(payments).set({ status: "failed", updatedAt: new Date() })
    .where(and(eq(payments.status, "created"), eq(payments.kind, "referral_fee"), lt(payments.createdAt, cutoff)))
    .returning({ id: payments.id });
  return rows.length;
}

/**
 * Worker step: send queued refunds to Razorpay. Runs inside the worker's lease, so only one copy runs at a time.
 * If Razorpay says the payment is already fully refunded (e.g. we crashed after refunding), we just record it.
 */
export async function processRefunds(db: Db, api: RazorpayApi = razorpay) {
  const due = await db.select().from(payments).where(and(
    isNotNull(payments.refundRequestedAt), isNull(payments.refundedAt), eq(payments.status, "captured"),
  )).limit(50);
  let done = 0, failed = 0;
  for (const p of due) {
    try {
      let refundId = "demo";
      if (p.providerPaymentId) {
        const r = await api.refund({ paymentId: p.providerPaymentId, amountPaise: p.amountPaise, receipt: `refund_${p.id}` });
        refundId = r.id;
      }
      await db.update(payments).set({ status: "refunded", providerRefundId: refundId, refundedAt: new Date(), updatedAt: new Date() })
        .where(eq(payments.id, p.id));
      done++;
    } catch (e) {
      // Already fully refunded on Razorpay's side → just record it.
      if (e instanceof RazorpayError && /fully refunded|already been refunded/i.test(e.message)) {
        await db.update(payments).set({ status: "refunded", refundedAt: new Date(), updatedAt: new Date() }).where(eq(payments.id, p.id));
        done++;
      } else {
        failed++;
        console.error(`[refunds] payment ${p.id} failed:`, e instanceof Error ? e.message : e);
      }
    }
  }
  return { done, failed };
}

/** Webhook: a refund finished on Razorpay's side. */
export async function markRefundProcessed(db: Db, providerPaymentId: string, providerRefundId: string) {
  await db.update(payments).set({ status: "refunded", providerRefundId, refundedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(payments.providerPaymentId, providerPaymentId), eq(payments.kind, "referral_fee")));
}

/** What a referrer has earned and what we still owe them (payouts are sent manually for now). */
export async function referrerEarnings(db: Db, referrerUserId: string) {
  const [owed] = await db.select({ total: sum(payments.amountPaise) }).from(payments)
    .where(and(eq(payments.userId, referrerUserId), eq(payments.kind, "payout"), isNull(payments.paidOutAt)));
  const [paid] = await db.select({ total: sum(payments.amountPaise) }).from(payments)
    .where(and(eq(payments.userId, referrerUserId), eq(payments.kind, "payout"), isNotNull(payments.paidOutAt)));
  return { owedPaise: Number(owed?.total ?? 0), paidPaise: Number(paid?.total ?? 0) };
}

/** For admins: every unpaid payout with the referrer's name and email. */
export async function pendingPayouts(db: Db) {
  return db.select({ id: payments.id, amountPaise: payments.amountPaise, createdAt: payments.createdAt, name: users.fullName, email: users.email,
    requestId: payments.referralRequestId })
    .from(payments).innerJoin(users, eq(users.id, payments.userId))
    .where(and(eq(payments.kind, "payout"), isNull(payments.paidOutAt))).orderBy(payments.createdAt);
}

export async function markPayoutPaid(db: Db, paymentId: string) {
  const rows = await db.update(payments).set({ paidOutAt: new Date(), status: "captured", updatedAt: new Date() })
    .where(and(eq(payments.id, paymentId), eq(payments.kind, "payout"), isNull(payments.paidOutAt))).returning({ id: payments.id });
  return rows.length > 0;
}

/** Used by the request flow when a fee-paid request is declined/expired. */
export async function queueRefundForRequest(db: Db, req: typeof referralRequests.$inferSelect) {
  const now = new Date();
  const [p] = await db.select().from(payments).where(and(eq(payments.referralRequestId, req.id), eq(payments.kind, "referral_fee"))).limit(1);
  if (!p) return; // development mode: the fee was never real money
  if (p.status === "captured" && !p.refundRequestedAt) {
    await db.update(payments).set({ refundRequestedAt: now, updatedAt: now }).where(eq(payments.id, p.id));
  }
}

/** Used by the request flow when the referrer submits: record what we owe them. */
export async function recordPayoutForRequest(db: Db, req: typeof referralRequests.$inferSelect, referrerUserId: string) {
  if (req.feePaise <= 0) return;
  const [exists] = await db.select({ id: payments.id }).from(payments)
    .where(and(eq(payments.referralRequestId, req.id), eq(payments.kind, "payout"))).limit(1);
  if (exists) return;
  await db.insert(payments).values({
    userId: referrerUserId, kind: "payout", status: "created", referralRequestId: req.id,
    amountPaise: Math.floor((req.feePaise * REFERRER_SHARE_PERCENT) / 100),
  });
}

