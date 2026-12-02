import Link from "next/link";
import { requireUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { ensureWelcomePoints, expireStaleRequests, pointsBalance, REFERRAL_POINTS_COST, unreadNotifications } from "@referorg/db";
import { getAgentsDashboard } from "@/lib/server/queries";
import { getMyApplications, getMyReferralRequests, getOpenJobs, getSentMessages } from "@/lib/server/queries2";
import { FollowUps, Notifications } from "./HomeWidgets";
import { Card, statusLabel, statusTone } from "@/components/PageHeader";

export const dynamic = "force-dynamic";
export const metadata = { title: "Home | ReferOrg" };

export default async function HomePage() {
  const user = await requireUser("/home");
  const db = getDb();
  await ensureWelcomePoints(db, user.id);
  await expireStaleRequests(db); // Phase 5 moves this to the background worker

  const [points, agents, apps, refs, jobs, notes, sent] = await Promise.all([
    pointsBalance(db, user.id), getAgentsDashboard(user.id), getMyApplications(user.id),
    getMyReferralRequests(user.id), getOpenJobs(), unreadNotifications(db, user.id), getSentMessages(user.id),
  ]);
  const first = user.fullName.split(" ")[0];
  const interviews = apps.filter((a) => ["interview", "offer", "hired"].includes(a.status)).length;
  const activeRefs = refs.filter((r) => ["requested", "accepted"].includes(r.status));

  return (
    <>
      <header className="dawn px-8 pb-10 pt-10">
        <div className="text-base font-bold text-[#E6F0EA]">Home</div>
        <h1 className="font-display text-[clamp(36px,5vw,60px)] font-black leading-[1.05] tracking-tight">Welcome back, {first}.</h1>
        <p className="mt-2 text-[#E6F0EA]">Here&apos;s where every route into your target companies stands.</p>
      </header>

      <div className="flex flex-col gap-12 px-8 pb-14 pt-2">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
          <Stat label="Waiting for your OK" value={agents.queue.length} tone="text-sky" href="/agents" />
          <Stat label="Active referral requests" value={activeRefs.length} tone="text-lime" href="/referrals" />
          <Stat label="Interviews won" value={interviews} tone="text-gold" href="/tracker" />
          <Stat label="Access points" value={points} tone="text-gold" hint={`= ${Math.floor(points / REFERRAL_POINTS_COST)} free referral requests`} />
        </div>

        <Notifications notes={notes.map((n) => ({ id: n.id, title: n.title, body: n.body, link: n.link, kind: n.kind }))} />

        <section className="flex flex-col gap-4">
          <h2 className="font-display text-[32px] font-extrabold">Do this next</h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-4">
            {agents.queue.length > 0 && <NextCard href="/agents" title={`Review ${agents.queue.length} jobs your agents found`} text="Approve or skip. Nothing is sent without you." />}
            <NextCard href="/map/acme-fintech" title="Open a company map" text="See who recruits for the role and the best route in." />
            <NextCard href="/decoder" title="Decode a rejection" text="Paste a &quot;we regret&quot; email and see what to fix first." />
          </div>
        </section>

        <FollowUps msgs={sent} />

        <div className="flex flex-wrap items-start gap-7">
          <section className="flex min-w-0 flex-[1_1_420px] flex-col gap-3">
            <h2 className="font-display text-[26px] font-extrabold">Recent applications</h2>
            {apps.length === 0 && <Card className="text-muted">No applications yet. Approve a job in Apply agents to get started.</Card>}
            {apps.slice(0, 5).map((a) => (
              <Card key={a.id} className="flex items-center justify-between gap-4">
                <div className="min-w-0"><div className="font-bold">{a.title}</div><div className="text-base text-muted">{a.company} · via {a.route}</div></div>
                <span className={`text-base font-bold ${statusTone[a.status] ?? ""}`}>{statusLabel[a.status]}</span>
              </Card>
            ))}
          </section>
          <section className="flex min-w-0 flex-[1_1_420px] flex-col gap-3">
            <h2 className="font-display text-[26px] font-extrabold">New jobs</h2>
            {jobs.slice(0, 5).map((j) => (
              <Link key={j.id} href={`/map/${j.slug}`}>
                <Card className="flex items-center justify-between gap-4 hover:bg-card-2">
                  <div className="min-w-0"><div className="font-bold">{j.title}</div><div className="text-base text-muted">{j.company} · {j.city ?? "Anywhere"}</div></div>
                  <span className="text-base font-semibold text-lime">See routes →</span>
                </Card>
              </Link>
            ))}
          </section>
        </div>
      </div>
    </>
  );
}

function Stat({ label, value, tone, href, hint }: { label: string; value: number; tone: string; href?: string; hint?: string }) {
  const body = (
    <div className="h-full rounded-xl bg-card p-5 hover:bg-card-2">
      <div className="text-base text-muted">{label}</div>
      <div className={`font-display text-[40px] font-extrabold ${tone}`}>{value}</div>
      {hint && <div className="text-[15px] text-muted">{hint}</div>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

function NextCard({ href, title, text }: { href: string; title: string; text: string }) {
  return (
    <Link href={href} className="flex flex-col gap-2 rounded-xl border border-line bg-card p-5 hover:border-lime">
      <span className="text-lg font-bold">{title}</span>
      <span className="text-base text-muted">{text}</span>
      <span className="text-base font-semibold text-lime">Go →</span>
    </Link>
  );
}
