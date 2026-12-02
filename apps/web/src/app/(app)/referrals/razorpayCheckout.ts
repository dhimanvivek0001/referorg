/** Loads Razorpay Checkout once and opens it. Resolves with Razorpay's proof of payment, or null if closed. */
type Proof = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };
declare global { interface Window { Razorpay?: new (opts: Record<string, unknown>) => { open(): void; on(e: string, f: (r: unknown) => void): void } } }

let loading: Promise<void> | null = null;
function loadScript() {
  if (window.Razorpay) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => { loading = null; reject(new Error("Couldn't load Razorpay. Check your internet and try again.")); };
    document.body.appendChild(s);
  });
  return loading;
}

export async function openCheckout(o: { keyId: string; orderId: string; amountPaise: number; name: string; email: string; description: string }) {
  await loadScript();
  return new Promise<Proof | null>((resolve) => {
    const rzp = new window.Razorpay!({
      key: o.keyId,
      order_id: o.orderId,
      amount: o.amountPaise,
      currency: "INR",
      name: "ReferOrg",
      description: o.description,
      prefill: { name: o.name, email: o.email },
      notes: { kind: "referral_fee" },
      theme: { color: "#C8F04B" },
      handler: (r: Proof) => resolve(r),
      modal: { ondismiss: () => resolve(null) },
    });
    rzp.on("payment.failed", () => { /* Checkout shows the error and lets them retry */ });
    rzp.open();
  });
}
