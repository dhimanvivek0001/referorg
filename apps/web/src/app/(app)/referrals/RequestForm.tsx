"use client";
import { useState, useTransition } from "react";
import { confirmPayment, requestReferral, startPayment } from "./actions";
import { openCheckout } from "./razorpayCheckout";

type Props = {
  companyName: string;
  feeLabel: string;
  points: number;
  pointsCost: number;
  jobs: { id: string; title: string; city: string | null }[];
  referrers: { id: string; name: string; title: string | null; tier: string; reliability: string | null; slotsLeft: number; freeOnly: boolean; completed: number }[];
  /** True when Razorpay keys are set: fees go through real (test or live) checkout. */
  paymentsLive: boolean;
};

export function RequestForm({ companyName, feeLabel, points, pointsCost, jobs, referrers, paymentsLive }: Props) {
  const [jobId, setJobId] = useState(jobs[0]?.id ?? "");
  const [referrerId, setReferrerId] = useState(referrers.find((r) => r.slotsLeft > 0)?.id ?? "");
  const [payWith, setPayWith] = useState<"points" | "fee">(points >= pointsCost ? "points" : "fee");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const chosen = referrers.find((r) => r.id === referrerId);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const paying = payWith === "fee" && !chosen?.freeOnly && paymentsLive;
      if (!paying) {
        const r = await requestReferral({ referrerId, jobId, payWith, note });
        setMsg(r.ok ? { ok: true, text: r.message ?? "Sent." } : { ok: false, text: r.error });
        if (r.ok) setNote("");
        return;
      }
      // Paid route: rules checked + order created on the server, then Razorpay Checkout, then we verify.
      const o = await startPayment({ referrerId, jobId, note });
      if (!o.ok) { setMsg({ ok: false, text: o.error }); return; }
      let proof;
      try {
        proof = await openCheckout({ ...o, description: `Referral request at ${companyName}` });
      } catch (err) {
        setMsg({ ok: false, text: err instanceof Error ? err.message : "Couldn't open payment." });
        return;
      }
      if (!proof) { setMsg({ ok: false, text: "Payment cancelled. Nothing was charged." }); return; }
      setMsg({ ok: true, text: "Payment received. Sending your request…" });
      const r = await confirmPayment({ orderId: proof.razorpay_order_id, razorpayPaymentId: proof.razorpay_payment_id, signature: proof.razorpay_signature });
      setMsg(r.ok ? { ok: true, text: r.message ?? "Sent." } : { ok: false, text: r.error });
      if (r.ok) setNote("");
    });
  };

  if (!jobs.length) return <p className="rounded-xl bg-card p-5 text-muted">No open jobs at {companyName} right now.</p>;
  if (!referrers.length) return <p className="rounded-xl bg-card p-5 text-muted">No verified referrers at {companyName} yet. Try the free recruiter route on the company map, or if you work here, verify on the Referrer page.</p>;

  return (
    <form onSubmit={submit} className="flex flex-col gap-5 rounded-2xl bg-card p-6">
      <label className="flex flex-col gap-2">
        <span className="font-semibold">Job</span>
        <select value={jobId} onChange={(e) => setJobId(e.target.value)} className="h-12 rounded-full bg-card-2 px-4 outline-none ring-lime focus:ring-2">
          {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}{j.city ? ` · ${j.city}` : ""}</option>)}
        </select>
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-semibold">Verified referrer</legend>
        {referrers.map((r) => (
          <label key={r.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 ${referrerId === r.id ? "border-lime" : "border-line"} ${r.slotsLeft === 0 ? "opacity-50" : ""}`}>
            <input type="radio" name="referrer" value={r.id} disabled={r.slotsLeft === 0} checked={referrerId === r.id} onChange={() => setReferrerId(r.id)} className="size-5 accent-[#C8F04B]" />
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{r.name} <span className="ml-1 rounded-full bg-gold px-2 py-0.5 text-[13px] font-bold capitalize text-ground">{r.tier}</span></span>
              <span className="block text-base text-muted">{r.title ?? "Employee"} · {r.reliability ? `${Number(r.reliability).toFixed(0)}% completion` : "new"} · {r.completed} referred · {r.slotsLeft} slots open{r.freeOnly ? " · helps for free" : ""}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {!chosen?.freeOnly && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-semibold">Pay with</legend>
          <div className="flex flex-wrap gap-3">
            <label className={`flex flex-1 cursor-pointer items-center gap-3 rounded-xl border p-4 ${payWith === "points" ? "border-lime" : "border-line"} ${points < pointsCost ? "opacity-50" : ""}`}>
              <input type="radio" name="pay" disabled={points < pointsCost} checked={payWith === "points"} onChange={() => setPayWith("points")} className="size-5 accent-[#C8F04B]" />
              <span><b className="text-gold">{pointsCost} points</b><span className="block text-base text-muted">You have {points}</span></span>
            </label>
            <label className={`flex flex-1 cursor-pointer items-center gap-3 rounded-xl border p-4 ${payWith === "fee" ? "border-lime" : "border-line"}`}>
              <input type="radio" name="pay" checked={payWith === "fee"} onChange={() => setPayWith("fee")} className="size-5 accent-[#C8F04B]" />
              <span><b>{feeLabel}</b><span className="block text-base text-muted">Held until they submit you{paymentsLive ? " · UPI, cards, netbanking" : " · test mode, no real money"}</span></span>
            </label>
          </div>
        </fieldset>
      )}

      <label className="flex flex-col gap-2">
        <span className="font-semibold">Short note to the referrer <span className="font-normal text-muted">(optional)</span></span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={4}
          placeholder="Why you fit this role, in 2–3 lines."
          className="rounded-xl bg-card-2 p-4 outline-none ring-lime focus:ring-2" />
      </label>

      <button disabled={pending || !referrerId || !jobId} className="min-h-12 rounded-full bg-lime font-bold text-ground disabled:opacity-60">
        {pending ? "Working…" : payWith === "fee" && !chosen?.freeOnly && paymentsLive ? `Pay ${feeLabel} and send request` : "Send referral request"}
      </button>
      <p className="text-[15px] text-muted">Refunded automatically if they decline or nobody refers you within 7 days. Payments are handled securely by Razorpay; we never see your card or UPI details.</p>
      {msg && <p role="status" className={`rounded-xl p-4 ${msg.ok ? "bg-[#26331A] text-lime" : "bg-[#3A2020] text-ink"}`}>{msg.text}</p>}
    </form>
  );
}
