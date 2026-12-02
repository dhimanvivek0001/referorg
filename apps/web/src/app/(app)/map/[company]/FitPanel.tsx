"use client";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { fitForJob, tailorForJob } from "./actions";

type FitRes = Awaited<ReturnType<typeof fitForJob>>;
type TailorRes = Awaited<ReturnType<typeof tailorForJob>>;

function Gate({ r }: { r: FitRes | TailorRes }) {
  if ("needsLogin" in r) return <Link href="/login" className="font-semibold text-lime">Sign in to see your fit →</Link>;
  if ("needsCv" in r) return <Link href="/profile" className="font-semibold text-lime">Add your CV to see your fit →</Link>;
  if ("error" in r) return <span>{r.error}</span>;
  return null;
}

export function FitPanel({ jobId }: { jobId: string }) {
  const [fit, setFit] = useState<FitRes | null>(null);
  const [tailor, setTailor] = useState<TailorRes | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => { start(async () => setFit(await fitForJob(jobId))); }, [jobId]);

  const ok = fit && "score" in fit ? fit : null;
  const tone = ok ? (ok.score >= 85 ? "text-gold" : ok.score >= 60 ? "text-lime" : "text-sky") : "";

  return (
    <section className="flex flex-col gap-4 rounded-2xl bg-card p-6" aria-live="polite">
      <div className="flex flex-wrap items-center gap-4">
        <div className={`font-display text-[52px] font-black leading-none ${tone}`}>{ok ? ok.score : "—"}<span className="text-2xl text-muted">/100</span></div>
        <div className="min-w-0 flex-1">
          <div className="font-bold">Your fit for this job {ok && !ok.ai && <span className="text-[15px] font-normal text-muted">· quick estimate</span>}</div>
          <div className="text-base text-muted">{!fit ? "Reading your CV and the job…" : ok ? ok.summary : <Gate r={fit} />}</div>
        </div>
        {ok && (
          <button disabled={pending} onClick={() => start(async () => setTailor(await tailorForJob(jobId)))}
            className="min-h-11 rounded-full bg-lime px-5 font-bold text-ground disabled:opacity-60">{pending && fit ? "Working…" : "Tailor my CV for this job"}</button>
        )}
      </div>

      {ok && (ok.strengths.length > 0 || ok.gaps.length > 0) && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4 text-base">
          <div><div className="mb-1 font-semibold text-lime">Strengths</div><ul className="flex flex-col gap-1">{ok.strengths.map((s) => <li key={s}>✓ {s}</li>)}</ul></div>
          <div><div className="mb-1 font-semibold text-sky">Gaps</div><ul className="flex flex-col gap-1">{ok.gaps.map((s) => <li key={s}>• {s}</li>)}</ul></div>
        </div>
      )}

      {tailor && ("summary" in tailor ? (
        <div className="flex flex-col gap-3 border-t border-line pt-4 text-base">
          <div><div className="font-semibold">Suggested CV summary</div><p className="mt-1 whitespace-pre-line rounded-lg bg-ground p-4">{tailor.summary}</p></div>
          {tailor.lead.length > 0 && <div><div className="font-semibold">Move these to the top</div><ul>{tailor.lead.map((s) => <li key={s}>→ {s}</li>)}</ul></div>}
          {tailor.add.length > 0 && <div><div className="font-semibold">Name these (you already have them)</div><p>{tailor.add.join(" · ")}</p></div>}
          {tailor.avoid.length > 0 && <div><div className="font-semibold text-gold">Don&apos;t claim these</div><p className="text-muted">{tailor.avoid.join(" · ")}. Your CV doesn&apos;t show them yet; be honest in interviews.</p></div>}
        </div>
      ) : <Gate r={tailor} />)}
    </section>
  );
}
