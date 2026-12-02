"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { markJobApplied } from "./actions";

export function MarkAppliedButton({ jobId }: { jobId: string }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (done) {
    return (
      <Link href="/tracker" className="rounded-full bg-card-2 px-5 py-2.5 text-base font-semibold text-lime">
        ✓ In your tracker
      </Link>
    );
  }
  return (
    <span className="flex flex-col gap-1">
      <button disabled={pending} title="Applied on the company's site? Add it to your tracker."
        onClick={() => start(async () => {
          const r = await markJobApplied(jobId);
          if (r.ok) setDone(true);
          else setError(r.error);
        })}
        className="rounded-full border border-[#727272] px-5 py-2.5 text-base font-semibold disabled:opacity-60">
        {pending ? "Saving…" : "I applied"}
      </button>
      {error && <span role="alert" className="max-w-[260px] text-[15px] text-muted">{error}</span>}
    </span>
  );
}
