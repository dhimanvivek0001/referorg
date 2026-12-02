import { requireUser } from "@/lib/server/auth";
import { REJECTION_TIPS } from "@referorg/db";
import { REJECTION_LABELS, tagsFor } from "@referorg/db/statuses";
import { getEmployerReasons, getMyApplications, getRejectionPattern } from "@/lib/server/queries2";
import Link from "next/link";
import { Card, PageHeader } from "@/components/PageHeader";
import { Decoder } from "./Decoder";

export const dynamic = "force-dynamic";
export const metadata = { title: "Rejection decoder — why was I rejected? | ReferOrg" };

export default async function DecoderPage({ searchParams }: { searchParams: Promise<{ app?: string }> }) {
  const user = await requireUser("/decoder");
  const { app } = await searchParams;
  const [apps, pattern, real] = await Promise.all([getMyApplications(user.id), getRejectionPattern(user.id), getEmployerReasons(user.id)]);
  const total = pattern.reduce((s, p) => s + Number(p.n), 0);

  return (
    <>
      <PageHeader eyebrow="Rejection decoder" title="“We regret…” — but why?">
        Paste the email. We estimate the most likely reason and what to fix first. With your CV in your profile, the AI compares the email, the job and your CV.
      </PageHeader>
      <div className="flex flex-wrap items-start gap-8 px-8 pb-14 pt-2">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-8">
          {real.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="font-display text-[26px] font-extrabold">Reasons from employers</h2>
              {real.map((r) => (
                <Card key={r.id} className="flex flex-col gap-2 border border-lime/40">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="font-bold">{r.company} · {r.title}</span>
                    <span className="rounded-full bg-lime px-2.5 py-0.5 text-[13px] font-bold text-ground">From the employer</span>
                  </div>
                  <div className="text-lg"><b>{REJECTION_LABELS[r.category]}</b>{r.detail ? <span className="text-muted"> · “{r.detail}”</span> : null}</div>
                  {r.nearMiss && (
                    <p className="text-base text-gold">
                      They said you were a strong candidate who just missed. <Link href="/profile#intros" className="underline">Join the near-miss pool</Link> so similar companies can find you.
                    </p>
                  )}
                  {tagsFor(r.category, r.tags).length > 0 ? (
                    <ul className="flex flex-col gap-2">
                      {tagsFor(r.category, r.tags).map((t) => (
                        <li key={t.id} className="text-base">
                          <span className="mr-2 rounded-full bg-sky px-2.5 py-0.5 text-[14px] font-bold text-ground">{t.label}</span>
                          <span className="text-muted">{t.tip}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <ul className="list-disc pl-5 text-base text-muted">{REJECTION_TIPS[r.category].tips.map((t) => <li key={t}>{t}</li>)}</ul>
                  )}
                </Card>
              ))}
            </section>
          )}
          <Decoder apps={apps.map((a) => ({ id: a.id, title: a.title, company: a.company }))} preselect={app} />
        </div>
        <aside className="flex max-w-[420px] flex-[1_1_320px] flex-col gap-3">
          <h2 className="font-display text-[26px] font-extrabold">Your pattern</h2>
          {total === 0 && <Card className="text-base text-muted">Save decoded rejections to your applications and we&apos;ll show what keeps coming up.</Card>}
          {pattern.map((p) => (
            <Card key={p.category} className="flex flex-col gap-2">
              <div className="flex justify-between"><span className="font-bold">{REJECTION_TIPS[p.category].title}</span><span className="text-gold">{Number(p.n)} of {total}</span></div>
              <div className="h-2 rounded bg-line"><div className="h-2 rounded bg-gold" style={{ width: `${(Number(p.n) / total) * 100}%` }} /></div>
            </Card>
          ))}
          {pattern[0] && Number(pattern[0].n) >= 2 && (
            <Card className="border border-gold text-base">Fix this first: <b>{REJECTION_TIPS[pattern[0].category].title}</b>. {REJECTION_TIPS[pattern[0].category].tips[0]}</Card>
          )}
        </aside>
      </div>
    </>
  );
}
