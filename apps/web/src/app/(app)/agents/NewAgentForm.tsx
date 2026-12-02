"use client";
import { useState, useTransition } from "react";
import { createAgentAction } from "./actions";

export function NewAgentForm() {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="flex min-h-[280px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#4A4A52] p-6 hover:border-lime">
        <span className="font-display text-[44px] font-extrabold leading-none text-lime">+</span>
        <span className="text-xl font-bold">New agent for another role</span>
        <span className="text-base text-muted">e.g. Strategy Consultant, Business Analyst</span>
      </button>
    );
  }

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    start(async () => {
      const r = await createAgentAction({
        roleName: String(f.get("role") ?? ""), cities: String(f.get("cities") ?? ""),
        minFit: Number(f.get("minFit")), dailyLimit: Number(f.get("limit")),
        mode: f.get("mode") === "auto" ? "auto" : "ask_first",
      });
      setMsg(r.ok ? { ok: true, text: r.message ?? "Created" } : { ok: false, text: r.error });
      if (r.ok) setOpen(false);
    });
  };

  const input = "h-11 rounded-full bg-card-2 px-4 outline-none ring-lime focus:ring-2";
  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl border border-lime bg-card p-6">
      <div className="text-[21px] font-bold">New agent</div>
      <label className="flex flex-col gap-1 text-base">Role<input name="role" required placeholder="Business Analyst" className={input} /></label>
      <label className="flex flex-col gap-1 text-base">Cities (comma separated)<input name="cities" placeholder="Pune, Remote" className={input} /></label>
      <div className="flex gap-3">
        <label className="flex flex-1 flex-col gap-1 text-base">Min fit<input name="minFit" type="number" min={50} max={100} defaultValue={85} className={input} /></label>
        <label className="flex flex-1 flex-col gap-1 text-base">Per day<input name="limit" type="number" min={1} max={20} defaultValue={3} className={input} /></label>
      </div>
      <label className="flex flex-col gap-1 text-base">Mode
        <select name="mode" defaultValue="ask_first" className={input}>
          <option value="ask_first">Ask me before each apply</option>
          <option value="auto">Auto-apply to strong matches</option>
        </select>
      </label>
      <div className="flex gap-2">
        <button disabled={pending} className="min-h-11 flex-1 rounded-full bg-lime font-bold text-ground disabled:opacity-60">Create agent</button>
        <button type="button" onClick={() => setOpen(false)} className="min-h-11 flex-1 rounded-full border border-[#727272] font-semibold">Cancel</button>
      </div>
      {msg && <p role="status" className="text-base">{msg.text}</p>}
    </form>
  );
}
