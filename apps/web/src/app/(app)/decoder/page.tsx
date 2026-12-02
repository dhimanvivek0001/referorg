import { requireUser } from "@/lib/server/auth";
import { REJECTION_TIPS } from "@referorg/db";
import { getMyApplications, getRejectionPattern } from "@/lib/server/queries2";
import { Card, PageHeader } from "@/components/PageHeader";
import { Decoder } from "./Decoder";

export const dynamic = "force-dynamic";
export const metadata = { title: "Rejection decoder — why was I rejected? | ReferOrg" };

export default async function DecoderPage({ searchParams }: { searchParams: Promise<{ app?: string }> }) {
  const user = await requireUser("/decoder");
  const { app } = await searchParams;
  const [apps, pattern] = await Promise.all([getMyApplications(user.id), getRejectionPattern(user.id)]);
  const total = pattern.reduce((s, p) => s + Number(p.n), 0);

  return (
    <>
      <PageHeader eyebrow="Rejection decoder" title="“We regret…” — but why?">
        Paste the email. We estimate the most likely reason and what to fix first. With your CV in your profile, the AI compares the email, the job and your CV.
      </PageHeader>
      <div className="flex flex-wrap items-start gap-8 px-8 pb-14 pt-2">
        <div className="min-w-0 flex-[999_1_560px]">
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
