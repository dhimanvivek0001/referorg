"use client";
import { useState, useTransition } from "react";
import { askForIntro } from "./actions";

export function IntroButton({ companyId, candidateId, status }: { companyId: string; candidateId: string; status: string | null }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (status) return <span className="text-base font-semibold capitalize text-muted">Intro {status}</span>;

  const send = () => start(async () => {
    const r = await askForIntro({ companyId, candidateId, message });
    setMsg(r.ok ? { ok: true, text: r.message ?? "Sent." } : { ok: false, text: r.error });
    if (r.ok) setOpen(false);
  });

  return (
    <div className="flex flex-col gap-2">
      {!open && !msg?.ok && (
        <button onClick={() => setOpen(true)} className="min-h-11 self-start rounded-full bg-lime px-5 font-bold text-ground">Request intro</button>
      )}
      {open && (
        <>
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3} maxLength={1000}
            placeholder="The role and why they could fit, in 2 lines."
            className="rounded-lg border border-line bg-ground p-3 text-base text-ink placeholder:text-muted" />
          <div className="flex gap-2">
            <button disabled={pending} onClick={send} className="min-h-11 rounded-full bg-lime px-5 font-bold text-ground disabled:opacity-60">{pending ? "Sending…" : "Send"}</button>
            <button onClick={() => setOpen(false)} className="min-h-11 rounded-full border border-[#727272] px-5 font-semibold">Cancel</button>
          </div>
        </>
      )}
      {msg && <p role="status" className={`text-base ${msg.ok ? "text-lime" : ""}`}>{msg.text}</p>}
    </div>
  );
}
