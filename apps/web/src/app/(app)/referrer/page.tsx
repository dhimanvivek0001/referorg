import { requireUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { expireStaleRequests } from "@referorg/db";
import { getReferrerInbox } from "@/lib/server/queries2";
import { Card, PageHeader, rupees, statusLabel, statusTone } from "@/components/PageHeader";
import { RespondButtons } from "./RespondButtons";

export const dynamic = "force-dynamic";
export const metadata = { title: "Referrer inbox | ReferOrg" };

export default async function ReferrerPage() {
  const user = await requireUser("/referrer");
  await expireStaleRequests(getDb());
  const inbox = await getReferrerInbox(user.id);

  if (!inbox) {
    return (
      <>
        <PageHeader eyebrow="Referrer inbox" title="Help people get in. Get paid for your time.">
          Verify your work email to start receiving referral requests from candidates who fit your team.
        </PageHeader>
        <div className="px-8 pb-14 pt-2">
          <Card className="max-w-2xl text-base">
            Work-email verification arrives in a later phase. For now, referrer profiles are created by an admin.
          </Card>
        </div>
      </>
    );
  }

  const open = inbox.requests.filter((r) => ["requested", "accepted"].includes(r.status));
  const done = inbox.requests.filter((r) => !["requested", "accepted"].includes(r.status));
  const p = inbox.profiles[0];

  return (
    <>
      <PageHeader eyebrow="Referrer inbox" title={`Referring at ${p.company}`}>
        {p.completed} referred · {p.accepted} accepted · tier <b className="capitalize text-gold">{p.tier}</b> · up to {p.capacity} active requests.
      </PageHeader>
      <div className="flex flex-col gap-10 px-8 pb-14 pt-2">
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-[28px] font-extrabold">Needs your action <span className="text-muted">{open.length}</span></h2>
          {open.length === 0 && <Card className="text-muted">You&apos;re all caught up.</Card>}
          {open.map((r) => (
            <Card key={r.id} className="flex flex-col gap-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-lg font-bold">{r.candidate} → {r.title}</div>
                  <div className="text-base text-muted">
                    {r.points ? `Paid with ${r.points} points` : r.feePaise ? `${rupees(r.feePaise)} held for you` : "Free request"} · closes {r.expiresAt.toLocaleDateString("en-IN")}
                  </div>
                </div>
                <span className={`font-bold ${statusTone[r.status] ?? ""}`}>{statusLabel[r.status]}</span>
              </div>
              {r.note && <p className="whitespace-pre-line rounded-lg bg-ground p-4 text-base">{r.note}</p>}
              <RespondButtons id={r.id} status={r.status} />
            </Card>
          ))}
        </section>
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-[28px] font-extrabold">History</h2>
          {done.length === 0 && <Card className="text-muted">Nothing yet.</Card>}
          {done.map((r) => (
            <Card key={r.id} className="flex items-center justify-between gap-3">
              <span>{r.candidate} → {r.title}</span>
              <span className={`font-bold ${statusTone[r.status] ?? ""}`}>{statusLabel[r.status]}</span>
            </Card>
          ))}
        </section>
      </div>
    </>
  );
}
