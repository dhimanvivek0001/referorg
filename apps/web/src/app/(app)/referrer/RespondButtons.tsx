"use client";
import { useState, useTransition } from "react";
import { respond } from "./actions";

export function RespondButtons({ id, status }: { id: string; status: string }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const go = (a: "accept" | "decline" | "submit") => start(async () => {
    const r = await respond(id, a);
    setErr(r.ok ? "" : r.error);
  });
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {status === "requested" && (
          <>
            <button disabled={pending} onClick={() => go("accept")} className="min-h-11 rounded-full bg-lime px-5 font-bold text-ground disabled:opacity-60">Accept</button>
            <button disabled={pending} onClick={() => go("decline")} className="min-h-11 rounded-full border border-[#727272] px-5 font-semibold disabled:opacity-60">Decline</button>
          </>
        )}
        {status === "accepted" && (
          <>
            <button disabled={pending} onClick={() => go("submit")} className="min-h-11 rounded-full bg-gold px-5 font-bold text-ground disabled:opacity-60">I&apos;ve submitted the referral</button>
            <button disabled={pending} onClick={() => go("decline")} className="min-h-11 rounded-full border border-[#727272] px-5 font-semibold disabled:opacity-60">Can&apos;t refer</button>
          </>
        )}
      </div>
      {err && <p role="alert" className="text-base">{err}</p>}
    </div>
  );
}
