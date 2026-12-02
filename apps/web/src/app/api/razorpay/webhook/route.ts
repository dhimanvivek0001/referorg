import { NextResponse } from "next/server";
import { completeReferralPayment, markRefundProcessed, RuleError, verifyWebhookSignature } from "@referorg/db";
import { getDb } from "@/lib/server/db";

export const dynamic = "force-dynamic";

/**
 * Razorpay calls this when a payment is captured or a refund finishes. It's the safety net for when
 * the candidate closes the browser right after paying. Set it up in Razorpay → Settings → Webhooks:
 *   URL: https://referorg.com/api/razorpay/webhook   Events: payment.captured, refund.processed
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const sig = req.headers.get("x-razorpay-signature") ?? "";
  if (!verifyWebhookSignature(raw, sig)) return NextResponse.json({ error: "bad signature" }, { status: 400 });

  type Entity = { id?: string; order_id?: string; payment_id?: string };
  let event: { event?: string; payload?: { payment?: { entity?: Entity }; refund?: { entity?: Entity } } };
  try { event = JSON.parse(raw); } catch { return NextResponse.json({ error: "bad body" }, { status: 400 }); }

  try {
    const db = getDb();
    if (event.event === "payment.captured") {
      const p = event.payload?.payment?.entity;
      if (p?.order_id && p?.id) {
        try {
          await completeReferralPayment(db, { orderId: p.order_id, providerPaymentId: p.id });
        } catch (e) {
          if (!(e instanceof RuleError)) throw e; // not one of our referral orders: nothing to do
        }
      }
    } else if (event.event === "refund.processed") {
      const r = event.payload?.refund?.entity;
      if (r?.payment_id && r?.id) await markRefundProcessed(db, r.payment_id, r.id);
    }
  } catch (e) {
    // A failure here makes Razorpay retry later, which is what we want.
    console.error("[razorpay webhook]", e);
    return NextResponse.json({ error: "retry" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
