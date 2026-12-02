"use client";
import { useState, useTransition } from "react";
import { confirmWorkEmailCode, sendWorkEmailCode } from "./actions";

const input = "min-h-12 w-full rounded-lg border border-line bg-ground px-4 text-base text-ink placeholder:text-muted";

/** Two steps: work email + job title → 6-digit code. */
export function VerifyForm({ compact = false, purpose = "referrer" }: { compact?: boolean; purpose?: "referrer" | "employer" }) {
  const [pending, start] = useTransition();
  const [email, setEmail] = useState("");
  const [title, setTitle] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<{ id: string; email: string; company: string; devCode?: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const send = () => start(async () => {
    const r = await sendWorkEmailCode(email, title, purpose);
    if (r.ok) { setSent({ id: r.verificationId, email: r.email, company: r.company, devCode: r.devCode }); setMsg(null); setCode(""); }
    else setMsg({ ok: false, text: r.error });
  });
  const confirm = () => start(async () => {
    if (!sent) return;
    const r = await confirmWorkEmailCode(sent.id, code);
    setMsg(r.ok ? { ok: true, text: purpose === "employer" ? `You're verified as hiring at ${sent.company}.` : `You're verified at ${sent.company}. Requests will appear here.` } : { ok: false, text: r.error });
  });

  return (
    <div className="flex max-w-xl flex-col gap-4 rounded-xl bg-card p-6">
      {!compact && <h2 className="font-display text-[26px] font-extrabold">{purpose === "employer" ? "Verify your hiring team email" : "Verify your work email"}</h2>}
      {!sent ? (
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <label className="flex flex-col gap-1.5">
            <span className="font-semibold">Work email</span>
            <input className={input} type="email" required autoComplete="email" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-semibold">Your job title</span>
            <input className={input} required placeholder={purpose === "employer" ? "e.g. Talent Acquisition Lead" : "e.g. Senior Data Analyst"} value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <p className="text-base text-muted">We send a 6-digit code to this address. We never show your email to candidates.</p>
          <button disabled={pending} className="min-h-12 self-start rounded-full bg-lime px-6 font-bold text-ground disabled:opacity-60">
            {pending ? "Sending…" : "Send code"}
          </button>
        </form>
      ) : msg?.ok ? null : (
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); confirm(); }}>
          <p className="text-base">We sent a code to <b>{sent.email}</b> ({sent.company}). It expires in 15 minutes.</p>
          {sent.devCode && (
            <p className="rounded-lg border border-gold/50 bg-ground p-3 text-base">
              Test mode (no email service yet): your code is <b className="text-gold">{sent.devCode}</b>
            </p>
          )}
          <label className="flex flex-col gap-1.5">
            <span className="font-semibold">6-digit code</span>
            <input className={`${input} max-w-[220px] tracking-[0.4em]`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button disabled={pending || code.length !== 6} className="min-h-12 rounded-full bg-lime px-6 font-bold text-ground disabled:opacity-60">
              {pending ? "Checking…" : "Verify"}
            </button>
            <button type="button" disabled={pending} onClick={() => { setSent(null); setMsg(null); }} className="min-h-12 rounded-full border border-[#727272] px-5 font-semibold">
              Use a different email
            </button>
          </div>
        </form>
      )}
      {msg && <p role="alert" className={`text-base ${msg.ok ? "font-bold text-lime" : ""}`}>{msg.text}</p>}
    </div>
  );
}
