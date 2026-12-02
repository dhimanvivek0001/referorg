import { requireUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { expireStaleRequests } from "@referorg/db";
import { getReferrerInbox } from "@/lib/server/queries2";
import { Card, PageHeader, rupees, statusLabel, statusTone } from "@/components/PageHeader";
import { RespondButtons } from "./RespondButtons";
import { VerifyForm } from "./VerifyForm";
import { referrerEarnings, REFERRER_SHARE_PERCENT, verifiedSince } from "@referorg/db";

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
          <div className="flex flex-col gap-6">
            <VerifyForm />
            <Card className="max-w-xl text-base text-muted">
              <b className="text-ink">How it works:</b> verify once, set how many requests you can take, and earn for every referral you submit.
              You can decline any request. Verification is renewed every 6 months.
            </Card>
          </div>
        </div>
      </>
    );
  }

  const open = inbox.requests.filter((r) => ["requested", "accepted"].includes(r.status));
  const done = inbox.requests.filter((r) => !["requested", "accepted"].includes(r.status));
  const p = inbox.profiles[0];
  const earnings = await referrerEarnings(getDb(), user.id);
  const expired = !p.verifiedAt || p.verifiedAt < verifiedSince();

  return (
    <>
      <PageHeader eyebrow="Referrer inbox" title={`Referring at ${p.company}`}>
        {expired ? <span className="font-bold text-gold">Please re-verify</span> : <span className="font-bold text-lime">✓ Verified</span>}
        {" "}· {p.completed} referred · {p.accepted} accepted · tier <b className="capitalize text-gold">{p.tier}</b> · up to {p.capacity} active requests.
      </PageHeader>
      <div className="flex flex-col gap-10 px-8 pb-14 pt-2">
        <section className="flex flex-wrap gap-4">
          <Card className="min-w-[220px] flex-1">
            <div className="text-base text-muted">Earned, to be paid</div>
            <div className="font-display text-[34px] font-black text-gold">{rupees(earnings.owedPaise)}</div>
          </Card>
          <Card className="min-w-[220px] flex-1">
            <div className="text-base text-muted">Paid to you so far</div>
            <div className="font-display text-[34px] font-black">{rupees(earnings.paidPaise)}</div>
          </Card>
          <Card className="min-w-[260px] flex-[2] text-base text-muted">
            You get {REFERRER_SHARE_PERCENT}% of each fee once you mark the referral submitted. Payouts go out monthly to your UPI/bank.
          </Card>
        </section>
        {expired && (
          <section className="flex flex-col gap-3">
            <p className="text-base">Your verification is over 6 months old, so candidates can&apos;t send you new requests. Verify again to stay listed.</p>
            <VerifyForm compact />
          </section>
        )}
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
        {!expired && (
          <details className="max-w-xl">
            <summary className="cursor-pointer text-base font-semibold">Changed jobs? Verify at another company</summary>
            <div className="mt-3"><VerifyForm compact /></div>
          </details>
        )}
      </div>
    </>
  );
}
