"use client";
import { useState, useTransition } from "react";
import { runAgentsNow } from "./actions";

export function RunNowButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  return (
    <div className="flex flex-col items-start gap-2">
      <button disabled={pending} onClick={() => start(async () => { const r = await runAgentsNow(); setMsg(r.ok ? r.message ?? "" : r.error); })}
        className="min-h-[52px] rounded-full bg-lime px-6 text-[17px] font-bold text-ground disabled:opacity-60">
        {pending ? "Searching…" : "Find jobs now"}
      </button>
      {msg && <p role="status" className="max-w-xs text-base text-[#E6F0EA]">{msg}</p>}
    </div>
  );
}
