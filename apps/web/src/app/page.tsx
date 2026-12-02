import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { Logo } from "@/components/Logo";

// Public landing page (SEO entry point). The app lives under /map, /agents, etc.
export default function Landing() {
  return (
    <div className="min-h-screen">
      <header className="dawn px-8 pb-24 pt-6">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <Logo />
          <Link href="/map/acme-fintech" className="rounded-full bg-lime px-5 py-2.5 font-bold text-ground">Open the app</Link>
        </div>
        <div className="mx-auto mt-20 flex max-w-6xl flex-col gap-6">
          <p className="font-bold text-[#E6F0EA]">Job referrals, mapped.</p>
          <h1 className="max-w-4xl font-display text-[clamp(44px,7vw,88px)] font-black leading-[1.02] tracking-tight">
            Every company has a way in. We map it for you.
          </h1>
          <p className="max-w-2xl text-xl text-[#E6F0EA]">
            See who recruits for the role, who to message first, and get a referral from a verified employee — or take the free route.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/map/acme-fintech" className="rounded-full bg-lime px-7 py-3.5 text-lg font-bold text-ground">See a company map</Link>
            <Link href="/agents" className="rounded-full border-2 border-ink px-7 py-3.5 text-lg font-bold">Meet the apply agents</Link>
          </div>
        </div>
      </header>
      <section className="mx-auto grid max-w-6xl grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-4 px-8 py-16">
        {[
          ["Company maps", "Who recruits for this role, the hiring manager, and the team — confirmed vs likely."],
          ["Referrals, protected", "Pay only if you get referred, or use free points. Refund if nobody refers you."],
          ["Rejection decoder", "Got a \"we regret\" email? Find the likely reason and what to fix first."],
        ].map(([t, d]) => (
          <div key={t} className="rounded-xl bg-card p-6">
            <h2 className="text-xl font-bold">{t}</h2>
            <p className="mt-2 text-muted">{d}</p>
          </div>
        ))}
      </section>
      <SiteFooter />
    </div>
  );
}
