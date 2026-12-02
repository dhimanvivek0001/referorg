"use client";
import { useState, useTransition } from "react";
import { answerIntro, setOpenToPool } from "./actions";

type Intro = { id: string; company: string; message: string; status: string; createdAt: string };

export function PoolAndIntros({ open, intros }: { open: boolean; intros: Intro[] }) {
  const [pending, start] = useTransition();
  const [isOpen, setIsOpen] = useState(open);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const toggle = () => start(async () => {
    const r = await setOpenToPool(!isOpen);
    if (r.ok) setIsOpen(!isOpen);
    setMsg(r.ok ? { ok: true, text: r.message ?? "" } : { ok: false, text: r.error });
  });
  const answer = (id: string, accept: boolean) => start(async () => {
    const r = await answerIntro(id, accept);
    setMsg(r.ok ? { ok: true, text: r.message ?? "" } : { ok: false, text: r.error });
  });

  return (
    <section id="intros" className="flex flex-col gap-4 rounded-xl bg-card p-6">
      <h2 className="font-display text-[26px] font-extrabold">Near-miss pool</h2>
      <p className="text-base text-muted">
        When an employer says you were a strong candidate who just missed, other companies hiring for similar roles can find you.
        They see your headline, experience, cities and target roles, <b className="text-ink">never your name or email</b> unless you accept their intro.
      </p>
      <label className="flex cursor-pointer items-center gap-3 text-base font-semibold">
        <input type="checkbox" checked={isOpen} disabled={pending} onChange={toggle} className="size-6 accent-[#C8F04B]" />
        Let employers find me in the near-miss pool
      </label>

      {intros.length > 0 && (
        <div className="flex flex-col gap-3">
          <h3 className="text-lg font-bold">Intro requests</h3>
          {intros.map((i) => (
            <div key={i.id} className="flex flex-col gap-2 rounded-lg bg-ground p-4">
              <div className="font-bold">{i.company}</div>
              <p className="whitespace-pre-line text-base">{i.message}</p>
              {i.status === "requested" ? (
                <div className="flex gap-2">
                  <button disabled={pending} onClick={() => answer(i.id, true)} className="min-h-11 rounded-full bg-lime px-5 font-bold text-ground disabled:opacity-60">Accept and share my details</button>
                  <button disabled={pending} onClick={() => answer(i.id, false)} className="min-h-11 rounded-full border border-[#727272] px-5 font-semibold">Decline</button>
                </div>
              ) : (
                <span className={`text-base font-semibold capitalize ${i.status === "accepted" ? "text-lime" : "text-muted"}`}>{i.status}</span>
              )}
            </div>
          ))}
        </div>
      )}
      {msg && <p role="status" className={`text-base ${msg.ok ? "text-lime" : ""}`}>{msg.text}</p>}
    </section>
  );
}
