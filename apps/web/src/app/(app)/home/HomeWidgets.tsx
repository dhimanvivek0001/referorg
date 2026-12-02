"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { clearNotifications, followUpAction } from "./actions";

type Note = { id: string; title: string; body: string | null; link: string | null; kind: string };
type Msg = { id: string; name: string; title: string | null; sentAt: string | null; count: number; overdue: boolean };

export function Notifications({ notes }: { notes: Note[] }) {
  const [pending, start] = useTransition();
  if (!notes.length) return null;
  return (
    <section className="flex flex-col gap-3" aria-label="Notifications">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-[26px] font-extrabold">What&apos;s new</h2>
        <button disabled={pending} onClick={() => start(async () => { await clearNotifications(); })} className="text-base font-semibold text-muted hover:text-ink">Mark all read</button>
      </div>
      {notes.map((n) => {
        const body = (
          <div className={`rounded-xl border-l-4 bg-card p-4 ${n.kind === "refund" ? "border-gold" : n.kind === "agent_found" ? "border-lime" : "border-sky"}`}>
            <div className="font-bold">{n.title}</div>
            {n.body && <div className="text-base text-muted">{n.body}</div>}
          </div>
        );
        return n.link ? <Link key={n.id} href={n.link} className="hover:opacity-90">{body}</Link> : <div key={n.id}>{body}</div>;
      })}
    </section>
  );
}

export function FollowUps({ msgs }: { msgs: Msg[] }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  if (!msgs.length) return null;
  const act = (id: string, a: "replied" | "followed_up" | "stop") => start(async () => { const r = await followUpAction(id, a); setErr(r.ok ? "" : r.error); });
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-[26px] font-extrabold">Messages you sent</h2>
      {msgs.map((m) => (
        <div key={m.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-card p-4">
          <div className="min-w-0 flex-[1_1_240px]">
            <div className="font-bold">{m.name}{m.title ? ` · ${m.title}` : ""}</div>
            <div className="text-base text-muted">
              Sent {m.sentAt ? new Date(m.sentAt).toLocaleDateString("en-IN") : ""} · follow-ups {m.count}/2
              {m.overdue && <span className="text-gold"> · time for a friendly nudge</span>}
            </div>
          </div>
          <button disabled={pending} onClick={() => act(m.id, "replied")} className="min-h-11 rounded-full bg-lime px-4 font-bold text-ground disabled:opacity-60">They replied</button>
          {m.count < 2 && <button disabled={pending} onClick={() => act(m.id, "followed_up")} className="min-h-11 rounded-full border border-[#727272] px-4 font-semibold disabled:opacity-60">I followed up</button>}
          <button disabled={pending} onClick={() => act(m.id, "stop")} className="min-h-11 rounded-full px-3 text-muted hover:text-ink">Stop tracking</button>
        </div>
      ))}
      {err && <p role="alert">{err}</p>}
    </section>
  );
}
