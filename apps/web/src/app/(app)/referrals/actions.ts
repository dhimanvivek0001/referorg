"use server";
import { revalidatePath } from "next/cache";
import {
  completeReferralPayment, createReferralRequest, razorpayConfigured, RuleError, startReferralPayment, verifyPaymentSignature,
} from "@referorg/db";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { safely, type ActionResult } from "@/lib/server/action";

const DONE = "Request sent. You'll be refunded automatically if they decline or nobody refers you within 7 days.";

/** Points, free referrers, or a fee in development (no Razorpay keys). */
export async function requestReferral(input: { referrerId: string; jobId: string; payWith: "points" | "fee"; note: string }): Promise<ActionResult> {
  const user = await requireUser("/referrals");
  const res = await safely(() => createReferralRequest(getDb(), { candidateId: user.id, ...input }), DONE);
  revalidatePath("/referrals");
  return res;
}

export type StartPaymentResult =
  | { ok: true; orderId: string; amountPaise: number; keyId: string; name: string; email: string }
  | { ok: false; error: string };

/** Step 1 of a paid request: check the rules and create a Razorpay order. Nothing is charged yet. */
export async function startPayment(input: { referrerId: string; jobId: string; note: string }): Promise<StartPaymentResult> {
  const user = await requireUser("/referrals");
  if (!razorpayConfigured()) return { ok: false, error: "Payments aren't set up yet." };
  try {
    const o = await startReferralPayment(getDb(), { candidateId: user.id, ...input });
    return { ok: true, orderId: o.orderId, amountPaise: o.amountPaise, keyId: process.env.RAZORPAY_KEY_ID!, name: user.fullName, email: user.email };
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Couldn't start the payment. Please try again." };
  }
}

/** Step 2: Razorpay Checkout says it's paid. We check Razorpay's signature before trusting it. */
export async function confirmPayment(input: { orderId: string; razorpayPaymentId: string; signature: string }): Promise<ActionResult> {
  await requireUser("/referrals");
  if (!verifyPaymentSignature(input.orderId, input.razorpayPaymentId, input.signature)) {
    return { ok: false, error: "We couldn't confirm this payment. If money was taken, it will be refunded automatically." };
  }
  try {
    const r = await completeReferralPayment(getDb(), { orderId: input.orderId, providerPaymentId: input.razorpayPaymentId });
    revalidatePath("/referrals");
    if (r.state === "refunding") return { ok: false, error: `Paid, but the request couldn't be sent: ${r.reason} A full refund has started.` };
    return { ok: true, message: DONE };
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Payment received. We're finishing your request; refresh in a minute." };
  }
}
