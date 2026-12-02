"use client";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { draftForContact, markSent } from "@/app/(app)/map/[company]/actions";
import type { Confidence, Contact } from "@/lib/types";

const badge: Record<Confidence, string> = {
  confirmed: "bg-lime text-ground border-lime",
  likely: "bg-sky text-ground border-sky",
  unverified: "bg-transparent text-muted border-[#727272]",
};

/** "Who to contact first" list + the outreach draft for the selected person. */
export function ContactsPanel({ contacts }: { contacts: Contact[] }) {
  const [picked, setPicked] = useState(0);
  const sel = contacts[picked];
  const [draft, setDraft] = useState(sel.draft);
  const [note, setNote] = useState<React.ReactNode>(null);
  const [pending, start] = useTransition();
  useEffect(() => { setDraft(contacts[picked].draft); setNote(null); }, [picked, contacts]);

  const writeWithAi = () => start(async () => {
    const r = await draftForContact(sel.id);
    if ("body" in r) { setDraft(`Subject: ${r.subject}\n\n${r.body}`); setNote(r.ai ? "Written from your CV. Edit anything before sending." : "Quick template. Add an AI key for drafts written from your CV."); }
    else if ("needsLogin" in r) setNote(<Link href="/login" className="text-lime">Sign in to write with AI →</Link>);
    else if ("needsCv" in r) setNote(<Link href="/profile" className="text-lime">Add your CV first →</Link>);
    else setNote(r.error);
  });

  return (
    <div className="flex flex-wrap items-start gap-7">
      <section className="flex min-w-0 flex-[999_1_560px] flex-col gap-3">
        <h2 className="font-display text-[32px] font-extrabold">Who to contact first</h2>
        <div className="grid grid-cols-[36px_minmax(0,2fr)_minmax(0,2.4fr)_120px] gap-4 border-b border-line px-3.5 pb-2.5 text-[15px] font-bold text-muted">
          <span>#</span><span>Person</span><span>Why them</span><span>Confidence</span>
        </div>
        {contacts.map((c, i) => {
          const on = i === picked;
          return (
            <button key={c.id} onClick={() => setPicked(i)} aria-pressed={on}
              className={`grid min-h-[72px] grid-cols-[36px_minmax(0,2fr)_minmax(0,2.4fr)_120px] items-center gap-4 rounded-md px-3.5 py-4 text-left hover:bg-line ${on ? "bg-line" : ""}`}>
              <span className={on ? "text-lime" : "text-muted"}>{i + 1}</span>
              <span className="flex min-w-0 flex-col">
                <span className={`font-semibold ${on ? "text-lime" : ""}`}>{c.name}</span>
                <span className="text-base text-muted">{c.role}</span>
              </span>
              <span className="text-base leading-snug text-muted">{c.why}</span>
              <span className={`justify-self-start rounded-full border px-2.5 py-0.5 text-[15px] font-bold capitalize ${badge[c.confidence]}`}>
                {c.confidence}
              </span>
            </button>
          );
        })}
      </section>

      <aside className="flex max-w-[400px] flex-[1_1_320px] flex-col gap-4 rounded-lg bg-card p-5">
        <div className="text-[15px] font-bold text-muted">Now contacting</div>
        <div>
          <div className="font-display text-[28px] font-extrabold">{sel.name}</div>
          <div className="text-base text-muted">{sel.role} · via {sel.channel}</div>
        </div>
        <label htmlFor="draft" className="sr-only">Message draft</label>
        <textarea id="draft" value={draft} onChange={(e) => setDraft(e.target.value)} rows={9}
          className="rounded-md bg-ground p-4 text-[17px] leading-relaxed outline-none ring-lime focus:ring-2" />
        <div className="flex flex-wrap gap-2.5">
          <button onClick={writeWithAi} disabled={pending} className="min-h-11 flex-1 rounded-full bg-lime font-bold text-ground disabled:opacity-60">{pending ? "Writing…" : "Write with AI"}</button>
          <button onClick={() => navigator.clipboard?.writeText(draft)} className="min-h-11 flex-1 rounded-full border border-[#727272] font-semibold">Copy</button>
        </div>
        <button disabled={pending} onClick={() => start(async () => {
          const r = await markSent(sel.id, draft);
          if ("ok" in r) setNote(r.message);
          else if ("needsLogin" in r) setNote(<Link href="/login" className="text-lime">Sign in to track messages →</Link>);
          else setNote(r.error);
        })} className="min-h-11 rounded-full border border-line font-semibold text-muted hover:border-lime hover:text-ink disabled:opacity-60">I sent this message</button>
        {note && <p role="status" className="text-[15px]">{note}</p>}
        <p className="text-[15px] text-muted">Nothing is sent without your approval. Copy it, send it from your email or LinkedIn, then tap “I sent this message” to get follow-up reminders.</p>
      </aside>
    </div>
  );
}
