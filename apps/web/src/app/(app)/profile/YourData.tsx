"use client";
import { useState, useTransition } from "react";
import { deleteMyAccount } from "./actions";

export function YourData() {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <section id="your-data" className="flex flex-col gap-4 rounded-xl bg-card p-6">
      <h2 className="font-display text-[26px] font-extrabold">Your data</h2>
      <p className="text-base text-muted">
        You own your data. Download everything we hold about you, or delete your account at any time.
        See the <a href="/privacy" className="underline">Privacy Policy</a> for details.
      </p>
      <div className="flex flex-wrap gap-2">
        <a href="/api/me/export" className="min-h-11 rounded-full border border-[#727272] px-5 py-2.5 font-semibold">Download my data</a>
        {!open && (
          <button onClick={() => setOpen(true)} className="min-h-11 rounded-full border border-[#E5484D] px-5 font-semibold text-[#FF8F8F]">Delete my account</button>
        )}
      </div>
      {open && (
        <div className="flex flex-col gap-3 rounded-lg border border-[#E5484D]/60 bg-ground p-4">
          <p className="text-base">
            This permanently erases your profile, CV, applications, agents, messages and intros. Open referral requests are cancelled and refunded.
            Payment records are kept without your name, because the law requires it. Unpaid referrer earnings are lost, so ask for them first.
            <b> This can&apos;t be undone.</b>
          </p>
          <label className="flex flex-col gap-1.5">
            <span className="font-semibold">Type DELETE to confirm</span>
            <input value={text} onChange={(e) => setText(e.target.value)} autoComplete="off"
              className="min-h-12 max-w-[240px] rounded-lg border border-line bg-card px-4 text-base text-ink" />
          </label>
          <div className="flex gap-2">
            <button disabled={pending || text.trim().toUpperCase() !== "DELETE"}
              onClick={() => start(async () => { const r = await deleteMyAccount(text); if (r && !r.ok) setError(r.error); })}
              className="min-h-11 rounded-full bg-[#E5484D] px-5 font-bold text-white disabled:opacity-50">
              {pending ? "Deleting…" : "Delete my account forever"}
            </button>
            <button onClick={() => { setOpen(false); setText(""); setError(null); }} className="min-h-11 rounded-full border border-[#727272] px-5 font-semibold">Cancel</button>
          </div>
          {error && <p role="alert" className="text-base">{error}</p>}
        </div>
      )}
    </section>
  );
}
