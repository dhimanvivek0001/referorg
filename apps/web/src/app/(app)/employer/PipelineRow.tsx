"use client";
import { useState, useTransition } from "react";
import { MAX_REJECTION_TAGS, REJECTION_CATEGORIES, REJECTION_LABELS, REJECTION_TAGS, tagsFor } from "@referorg/db/statuses";
import { moveForward, rejectWithReason } from "./actions";

type Row = {
  id: string; status: string; route: string; candidate: string; headline: string | null; years: number | null;
  jobTitle: string; jobCity: string | null; fit: number | null; appliedAt: string | null;
  employerReason: { category: string; nearMiss: boolean; tags: string[] } | null;
};

const NEXT: Record<string, { to: "acknowledged" | "interview" | "offer" | "hired"; label: string } | undefined> = {
  applied: { to: "acknowledged", label: "Mark reviewed" },
  acknowledged: { to: "interview", label: "Move to interview" },
  interview: { to: "offer", label: "Made an offer" },
  offer: { to: "hired", label: "Hired" },
};

export function PipelineRow({ row }: { row: Row }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<(typeof REJECTION_CATEGORIES)[number] | "">("");
  const [tags, setTags] = useState<string[]>([]);
  const pickCategory = (c: (typeof REJECTION_CATEGORIES)[number]) => { setCategory(c); setTags([]); };
  const toggleTag = (id: string) =>
    setTags((t) => (t.includes(id) ? t.filter((x) => x !== id) : t.length >= MAX_REJECTION_TAGS ? t : [...t, id]));
  const [detail, setDetail] = useState("");
  const [nearMiss, setNearMiss] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const next = NEXT[row.status];
  const closed = row.status === "rejected" || row.status === "hired";

  const reject = () => start(async () => {
    if (!category || !tags.length) return;
    const r = await rejectWithReason({ applicationId: row.id, category, tags, detail, nearMiss });
    setMsg(r.ok ? { ok: true, text: r.message ?? "Sent." } : { ok: false, text: r.error });
    if (r.ok) setOpen(false);
  });
  const forward = () => start(async () => {
    if (!next) return;
    const r = await moveForward(row.id, next.to);
    if (!r.ok) setMsg({ ok: false, text: r.error });
  });

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-lg font-bold">
            {row.candidate}
            {row.route === "referral" && <span className="ml-2 rounded-full bg-gold px-2 py-0.5 text-[13px] font-bold text-ground">Referred</span>}
          </div>
          <div className="text-base text-muted">
            {row.jobTitle}{row.jobCity ? ` · ${row.jobCity}` : ""}
            {row.headline ? ` · ${row.headline}` : ""}{row.years != null ? ` · ${row.years} yrs` : ""}
          </div>
        </div>
        <div className="text-right">
          {row.fit != null && <div className="font-display text-2xl font-black text-lime">{row.fit}<span className="text-base text-muted"> fit</span></div>}
          <div className="text-[15px] capitalize text-muted">{row.status.replace("_", " ")}</div>
        </div>
      </div>

      {row.employerReason ? (
        <p className="text-base text-muted">
          Reason sent: <b className="text-ink">{REJECTION_LABELS[row.employerReason.category as keyof typeof REJECTION_LABELS]}</b>
          {(() => {
            const t = tagsFor(row.employerReason.category as (typeof REJECTION_CATEGORIES)[number], row.employerReason.tags);
            return t.length ? ` · ${t.map((x) => x.label).join(", ")}` : "";
          })()}
          {row.employerReason.nearMiss ? " · marked near miss" : ""}
        </p>
      ) : !closed && (
        <div className="flex flex-wrap gap-2">
          {next && <button disabled={pending} onClick={forward} className="min-h-11 rounded-full bg-lime px-5 font-bold text-ground disabled:opacity-60">{next.label}</button>}
          <button disabled={pending} onClick={() => setOpen((o) => !o)} className="min-h-11 rounded-full border border-[#727272] px-5 font-semibold">
            {open ? "Cancel" : "Not moving forward"}
          </button>
        </div>
      )}

      {open && (
        <div className="flex flex-col gap-3 rounded-lg bg-ground p-4">
          <div className="font-semibold">1. Main reason</div>
          <div className="flex flex-wrap gap-2">
            {REJECTION_CATEGORIES.map((c) => (
              <button key={c} type="button" onClick={() => pickCategory(c)} aria-pressed={category === c}
                className={`rounded-full px-4 py-2 text-base ${category === c ? "bg-lime font-bold text-ground" : "border border-line"}`}>
                {REJECTION_LABELS[c]}
              </button>
            ))}
          </div>
          {category && (
            <>
              <div className="font-semibold">
                2. What exactly? <span className="font-normal text-muted">Pick up to {MAX_REJECTION_TAGS} · the candidate gets a tip for each</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {REJECTION_TAGS[category].map((t) => {
                  const on = tags.includes(t.id);
                  const full = !on && tags.length >= MAX_REJECTION_TAGS;
                  return (
                    <button key={t.id} type="button" onClick={() => toggleTag(t.id)} aria-pressed={on} disabled={full}
                      className={`rounded-full px-4 py-2 text-base ${on ? "bg-sky font-bold text-ground" : "border border-line"} disabled:opacity-40`}>
                      {on ? "✓ " : ""}{t.label}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          <input value={detail} onChange={(e) => setDetail(e.target.value)} maxLength={500} placeholder="One line of detail (optional), e.g. needed more SQL depth"
            className="min-h-12 rounded-lg border border-line bg-card px-4 text-base text-ink placeholder:text-muted" />
          <label className="flex items-center gap-3 text-base">
            <input type="checkbox" checked={nearMiss} onChange={(e) => setNearMiss(e.target.checked)} className="size-5 accent-[#C8F04B]" />
            <span>Strong candidate who just missed. Add to the near-miss pool (only if they opt in).</span>
          </label>
          <button disabled={pending || !category || !tags.length} onClick={reject} className="min-h-11 self-start rounded-full bg-lime px-5 font-bold text-ground disabled:opacity-60">
            {pending ? "Sending…" : "Send reason"}
          </button>
        </div>
      )}
      {msg && <p role="status" className={`text-base ${msg.ok ? "text-lime" : ""}`}>{msg.text}</p>}
    </div>
  );
}
