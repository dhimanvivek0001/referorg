import Link from "next/link";
import { requireUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { ensureWelcomePoints, expireStaleRequests, FEE_PAISE_BY_TIER, pointsBalance, razorpayConfigured, REFERRAL_POINTS_COST } from "@referorg/db";
import { getMyReferralRequests, getReferralOptions, getSidebarTargets } from "@/lib/server/queries2";
import { Card, PageHeader, rupees, statusLabel, statusTone } from "@/components/PageHeader";
import { RequestForm } from "./RequestForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Referrals | ReferOrg" };

const escrowLabel: Record<string, string> = { none: "", held: "Payment held", released: "Paid to referrer", refunded: "Refunded" };

export default async function ReferralsPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const user = await requireUser("/referrals");
  const db = getDb();
  await ensureWelcomePoints(db, user.id);
  await expireStaleRequests(db);
  const { company } = await searchParams;
  const slug = company ?? "acme-fintech";

  const [points, mine, options, companies] = await Promise.all([
    pointsBalance(db, user.id), getMyReferralRequests(user.id), getReferralOptions(slug), getSidebarTargets(),
  ]);

  return (
    <>
      <PageHeader eyebrow="Referrals" title="Get referred, protected.">
        Pick a verified employee. Pay with points or a fee that&apos;s only released if they actually submit you.
      </PageHeader>
      <div className="flex flex-wrap items-start gap-8 px-8 pb-14 pt-2">
        <section className="flex min-w-0 flex-[1_1_480px] flex-col gap-4">
          <h2 className="font-display text-[28px] font-extrabold">Request a referral</h2>
          <div className="flex flex-wrap gap-2">
            {companies.map((c) => (
              <Link key={c.slug} href={`/referrals?company=${c.slug}`}
                className={`rounded-full px-4 py-2 text-base font-semibold ${c.slug === slug ? "bg-lime text-ground" : "border border-[#727272]"}`}>{c.company}</Link>
            ))}
          </div>
          {options ? (
            <RequestForm
              companyName={options.company.name}
              feeLabel={rupees(FEE_PAISE_BY_TIER[options.company.tier])}
              points={points}
              pointsCost={REFERRAL_POINTS_COST}
              paymentsLive={razorpayConfigured()}
              jobs={options.jobs}
              referrers={options.referrers.filter((r) => r.userId !== user.id).map(({ userId: _u, ...r }) => r)}
            />
          ) : <Card className="text-muted">Company not found.</Card>}
        </section>

        <section className="flex min-w-0 flex-[1_1_380px] flex-col gap-3">
          <h2 className="font-display text-[28px] font-extrabold">Your requests</h2>
          <Card className="text-base">You have <b className="text-gold">{points} points</b> = {Math.floor(points / REFERRAL_POINTS_COST)} free requests.</Card>
          {mine.length === 0 && <Card className="text-muted">No requests yet.</Card>}
          {mine.map((r) => (
            <Card key={r.id} className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-3">
                <div className="font-bold">{r.title}</div>
                <span className={`text-base font-bold ${statusTone[r.status] ?? ""}`}>{statusLabel[r.status]}</span>
              </div>
              <div className="text-base text-muted">{r.company} · referrer {r.referrer}</div>
              <div className="text-[15px] text-muted">
                {r.points ? `${r.points} points` : r.feePaise ? rupees(r.feePaise) : "Free"}
                {escrowLabel[r.escrow] ? ` · ${escrowLabel[r.escrow]}` : ""}
                {["requested", "accepted"].includes(r.status) ? ` · closes ${r.expiresAt.toLocaleDateString("en-IN")}` : ""}
              </div>
            </Card>
          ))}
        </section>
      </div>
    </>
  );
}
