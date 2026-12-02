"use client";
import { useState, useTransition } from "react";
import { saveProfile } from "./actions";

type Initial = { headline: string; years: string; cities: string; roles: string; salaryFloor: string; cv: string };

export function ProfileForm({ initial }: { initial: Initial }) {
  const [v, setV] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof Initial) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });
  const field = "h-12 rounded-full bg-card-2 px-5 outline-none ring-lime focus:ring-2";

  return (
    <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await saveProfile(v); setMsg(r.ok ? { ok: true, text: r.message ?? "Saved" } : { ok: false, text: r.error }); }); }}
      className="flex flex-col gap-5 rounded-2xl bg-card p-6">
      <label className="flex flex-col gap-2"><span className="font-semibold">Headline</span>
        <input value={v.headline} onChange={set("headline")} maxLength={160} placeholder="Marketing & business analyst, B2B SaaS" className={field} /></label>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        <label className="flex flex-col gap-2"><span className="font-semibold">Years of experience</span>
          <input value={v.years} onChange={set("years")} inputMode="numeric" placeholder="3" className={field} /></label>
        <label className="flex flex-col gap-2"><span className="font-semibold">Salary floor (₹ per year)</span>
          <input value={v.salaryFloor} onChange={set("salaryFloor")} inputMode="numeric" placeholder="1200000" className={field} /></label>
      </div>
      <label className="flex flex-col gap-2"><span className="font-semibold">Target roles <span className="font-normal text-muted">(comma separated)</span></span>
        <input value={v.roles} onChange={set("roles")} placeholder="Business Analyst, Data Analyst, Marketing Analyst" className={field} /></label>
      <label className="flex flex-col gap-2"><span className="font-semibold">Cities</span>
        <input value={v.cities} onChange={set("cities")} placeholder="Pune, Remote" className={field} /></label>
      <label className="flex flex-col gap-2"><span className="font-semibold">Your CV <span className="font-normal text-muted">(open your CV, select all, copy, paste here)</span></span>
        <textarea value={v.cv} onChange={set("cv")} rows={14} maxLength={30000} className="rounded-xl bg-card-2 p-4 text-[17px] outline-none ring-lime focus:ring-2"
          placeholder="Paste your whole CV as text: summary, experience, skills, education." /></label>
      <p className="text-[15px] text-muted">Your CV is used only to score fit, tailor suggestions and draft messages for you. It&apos;s sent to our AI provider (Anthropic) for that, and never shown to employers without your action.</p>
      <button disabled={pending} className="min-h-12 self-start rounded-full bg-lime px-7 font-bold text-ground disabled:opacity-60">{pending ? "Saving…" : "Save profile"}</button>
      {msg && <p role="status" className={msg.ok ? "text-lime" : ""}>{msg.text}</p>}
    </form>
  );
}
