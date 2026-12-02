import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCompanyMap } from "@/lib/server/queries";
import { ContactsPanel } from "@/components/ContactsPanel";
import { OrgTree } from "@/components/OrgTree";
import { FitPanel } from "./FitPanel";

type Props = { params: Promise<{ company: string }>; searchParams: Promise<{ job?: string }> };

// SEO: every company map is its own page with a keyword-rich title.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { company } = await params;
  const m = await getCompanyMap(company);
  if (!m) return { title: "Company map | ReferOrg" };
  return {
    title: `Get a referral at ${m.company} ${m.city} — ${m.role} | ReferOrg`,
    description: `Who recruits for ${m.role} at ${m.company}, who to contact first, and the best route in.`,
  };
}

export const revalidate = 300; // cache each map page for 5 minutes (fast + cheap at scale)

export default async function CompanyMapPage({ params, searchParams }: Props) {
  const { company } = await params;
  const { job } = await searchParams;
  const m = await getCompanyMap(company, job);
  if (!m) notFound();

  return (
    <>
      <header className="dawn flex flex-col gap-7 px-8 pb-8 pt-5">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="q" className="sr-only">Search companies or roles</label>
          <input id="q" type="search" placeholder="Search a company you want to join"
            className="h-11 max-w-[420px] flex-[1_1_260px] rounded-full bg-ink px-5 text-[17px] text-ground outline-none" />
          <div className="ml-auto flex items-center gap-2.5">
            <span className="rounded-full bg-black px-3 py-1.5 text-[15px] font-bold">PRO</span>
            <button aria-label="Account" className="size-11 rounded-full bg-black font-bold">V</button>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-7">
          <div className="flex size-[196px] shrink-0 flex-col justify-between rounded-md p-[18px] shadow-[0_8px_40px_rgba(0,0,0,.55)]"
            style={{ background: "radial-gradient(circle at 82% 18%, #F2C14E 0%, rgba(242,193,78,0) 48%), linear-gradient(160deg, #1F6B4F 0%, #0F3D2E 100%)" }}>
            <div className="text-[15px] font-bold">Route map</div>
            <div className="font-display text-[28px] font-black uppercase leading-none">{m.company}</div>
          </div>
          <div className="flex min-w-0 flex-[1_1_400px] flex-col gap-2.5">
            <div className="text-base font-bold text-[#E6F0EA]">Company map</div>
            <h1 className="font-display text-[clamp(40px,5.5vw,72px)] font-black leading-[1.04] tracking-tight">{m.role}</h1>
            <div className="text-[17px] text-[#E6F0EA]">
              {m.company} · {m.city} · {m.workMode} · Posted {m.postedDaysAgo} days ago · {m.routes.length} routes found · {m.contacts.length} people mapped
            </div>
          </div>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-4 px-8 pb-6 pt-2">
        <button aria-label="Start route" className="flex size-[60px] items-center justify-center rounded-full bg-lime">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z" fill="#17171B" /></svg>
        </button>
        <span className="font-semibold">Start route</span>
        <Link href={`/referrals?company=${m.slug}`} className="rounded-full border border-[#727272] px-5 py-2.5 text-base font-semibold">Ask for referral</Link>
        {m.applyUrl && (
          <a href={m.applyUrl} target="_blank" rel="noopener noreferrer" className="rounded-full border border-[#727272] px-5 py-2.5 text-base font-semibold">
            Apply on company site ↗
          </a>
        )}
        <button className="rounded-full border border-[#727272] px-5 py-2.5 text-base font-semibold">Save target</button>
        <div className="ml-auto flex flex-wrap gap-2">
          <span className="rounded-md bg-card-2 px-3 py-2 text-base">Cheapest route <b className="text-lime">₹0</b></span>
        </div>
      </div>

      <div className="flex flex-col gap-14 px-8 pb-12">
        {m.jobId && <FitPanel jobId={m.jobId} />}
        {m.otherJobs.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="font-display text-[24px] font-extrabold">More open roles at {m.company}</h2>
            <div className="flex flex-wrap gap-2">
              {m.otherJobs.map((o) => (
                <Link key={o.id} href={`/map/${m.slug}?job=${o.id}`} className="rounded-full border border-[#727272] px-4 py-2 text-base">
                  {o.title}{o.city ? <span className="text-muted"> · {o.city}</span> : null}
                </Link>
              ))}
            </div>
          </section>
        )}
        <section className="flex flex-col gap-4">
          <h2 className="font-display text-[32px] font-extrabold">Best routes in</h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
            {m.routes.map((r) => (
              <div key={r.id} className="flex flex-col gap-3 rounded-lg bg-card p-6">
                <div className={`text-[15px] font-bold ${r.kind === "paid" ? "text-gold" : "text-lime"}`}>{r.label}</div>
                <div className="text-xl font-bold">{r.title}</div>
                <div className="text-[17px] leading-relaxed text-muted">{r.detail}</div>
                <div className="text-base">{r.meta}</div>
              </div>
            ))}
          </div>
        </section>

        {m.contacts.length > 0 ? <ContactsPanel contacts={m.contacts} /> : (
          <div className="rounded-lg bg-card p-6 text-muted">We&apos;re still mapping the people for this role. Try the direct route meanwhile.</div>
        )}
        {m.tree.length > 0 && <OrgTree groups={m.tree} />}
      </div>
    </>
  );
}
