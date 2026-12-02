"use client";
import { useState, useTransition } from "react";
import { decode, saveToApplication, type DecodeResult } from "./actions";

type Result = DecodeResult;
type App = { id: string; title: string; company: string };

export function Decoder({ apps, preselect }: { apps: App[]; preselect?: string }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [appId, setAppId] = useState(preselect ?? "");
  const [saved, setSaved] = useState("");
  const [pending, start] = useTransition();

  const run = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved("");
    start(async () => setResult(await decode(text, appId || undefined)));
  };

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={run} className="flex flex-col gap-3 rounded-2xl bg-card p-6">
        <label htmlFor="mail" className="font-semibold">Paste the rejection email</label>
        <textarea id="mail" value={text} onChange={(e) => setText(e.target.value)} rows={8} maxLength={8000}
          placeholder={"Dear Vivek,\n\nThank you for your interest… after careful consideration we have decided to move forward with other candidates…"}
          className="rounded-xl bg-card-2 p-4 outline-none ring-lime focus:ring-2" />
        {apps.length > 0 && (
          <label className="flex flex-wrap items-center gap-3 text-base">
            <span className="font-semibold">Which application? <span className="font-normal text-muted">(optional, makes it smarter)</span></span>
            <select value={appId} onChange={(e) => setAppId(e.target.value)} className="h-11 rounded-full bg-card-2 px-4 outline-none">
              <option value="">Not sure / not tracked</option>
              {apps.map((a) => <option key={a.id} value={a.id}>{a.title} · {a.company}</option>)}
            </select>
          </label>
        )}
        <button disabled={pending} className="min-h-12 self-start rounded-full bg-lime px-6 font-bold text-ground disabled:opacity-60">
          {pending ? "Reading…" : "Decode it"}
        </button>
      </form>

      {result && "error" in result && <p role="alert" className="rounded-xl bg-card p-4">{result.error}</p>}

      {result && !("error" in result) && (
        <section className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-6" aria-live="polite">
          <div className="text-[15px] font-bold text-sky">Likely reason · {result.ai ? "AI estimate" : "quick estimate"} · {result.confidence} confidence</div>
          <h2 className="font-display text-3xl font-extrabold">{result.title}</h2>
          <p className="text-base text-muted">{result.explanation}</p>
          <div>
            <div className="mb-2 font-semibold">What to do next</div>
            <ul className="flex flex-col gap-2">{result.tips.map((t) => <li key={t} className="text-base">→ {t}</li>)}</ul>
          </div>
          {apps.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
              <span className="text-base font-semibold">{appId ? "Save this reason to the application" : "Choose the application above to save this"}</span>
              <button disabled={!appId || pending}
                onClick={() => start(async () => { const r = await saveToApplication(appId, result.category, text); setSaved(r.ok ? r.message ?? "Saved" : r.error); })}
                className="min-h-11 rounded-full border border-[#727272] px-5 font-semibold disabled:opacity-50">Save</button>
              {saved && <span role="status" className="text-base text-lime">{saved}</span>}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
