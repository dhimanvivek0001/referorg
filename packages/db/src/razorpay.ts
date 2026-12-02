/**
 * Small Razorpay client using its REST API (no SDK needed).
 * Test keys (rzp_test_…) move no real money. Never put the key secret in browser code: only RAZORPAY_KEY_ID is public.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const razorpayConfigured = () => Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
export const razorpayTestMode = () => (process.env.RAZORPAY_KEY_ID ?? "").startsWith("rzp_test_");

export class RazorpayError extends Error {
  constructor(message: string, public status: number, public code?: string) { super(message); }
}

/** The calls we use. Tests swap in a fake with the same shape. */
export type RazorpayApi = {
  createOrder(input: { amountPaise: number; receipt: string; notes: Record<string, string> }): Promise<{ id: string; amount: number }>;
  refund(input: { paymentId: string; amountPaise: number; receipt: string }): Promise<{ id: string }>;
};

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const id = process.env.RAZORPAY_KEY_ID, secret = process.env.RAZORPAY_KEY_SECRET;
  if (!id || !secret) throw new RazorpayError("Razorpay keys are not set", 0);
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: { authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { description?: string; code?: string } } & T;
  if (!res.ok) throw new RazorpayError(json.error?.description ?? `Razorpay replied ${res.status}`, res.status, json.error?.code);
  return json;
}

export const razorpay: RazorpayApi = {
  createOrder: ({ amountPaise, receipt, notes }) =>
    call("POST", "/orders", { amount: amountPaise, currency: "INR", receipt: receipt.slice(0, 40), notes }),
  refund: ({ paymentId, amountPaise, receipt }) =>
    call("POST", `/payments/${encodeURIComponent(paymentId)}/refund`, { amount: amountPaise, speed: "normal", receipt: receipt.slice(0, 40) }),
};

function safeEqualHex(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Checkout success: Razorpay signs "order_id|payment_id" with our key secret. */
export function verifyPaymentSignature(orderId: string, paymentId: string, signature: string, secret = process.env.RAZORPAY_KEY_SECRET ?? "") {
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
  return safeEqualHex(expected, signature);
}

/** Webhooks: Razorpay signs the raw request body with the webhook secret. */
export function verifyWebhookSignature(rawBody: string, signature: string, secret = process.env.RAZORPAY_WEBHOOK_SECRET ?? "") {
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeEqualHex(expected, signature);
}
