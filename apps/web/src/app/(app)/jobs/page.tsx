import Link from "next/link";
import { getOpenJobs } from "@/lib/server/queries2";
import { PageHeader } from "@/components/PageHeader";

export const metadata = { title: "Find jobs — open roles with referral routes | ReferOrg" };
export const dynamic = "force-dynamic"; // always fresh; never needs the database while building

const CITIES = ["Pune", "Mumbai", "Bengaluru", "Hyderabad", "Remote"];

function postedLabel(d: Date | null) {
  if (!d) return null;
  const days = Math.max(0, Math.round((Date.now() - d.getTime()) / 864e5));
  return days === 0 ? "Posted today" : days === 1 ? "Posted yesterday" : `Posted ${days} days ago`;
}

export default async function JobsPage({ searchParams }: { searchParams: Promise<{ city?: string; q?: string }> }) {
  const { city, q } = await searchParams;
  const jobs = await getOpenJobs(city, q);
  const link = (c?: string) => {
    const p = new URLSearchParams();
    if (c) p.set("city", c);
    if (q) p.set("q", q);
    const s = p.toString();
    return s ? `/jobs?${s}` : "/jobs";
  };
  return (
    <>
      <PageHeader eyebrow="Find jobs" title="Open roles, with a route in.">
        Live roles from company career pages, refreshed every few hours. Every job links to its company map: the recruiter, the team, and who can refer you.
      </PageHeader>
      <div className="flex flex-col gap-6 px-8 pb-14 pt-2">
        <form action="/jobs" className="flex flex-wrap gap-2">
          {city && <input type="hidden" name="city" value={city} />}
          <input name="q" defaultValue={q ?? ""} placeholder="Search a role or company, e.g. Data Analyst"
            className="min-w-[260px] flex-1 rounded-full border border-line bg-card px-5 py-3 text-base text-ink placeholder:text-muted" />
          <button className="rounded-full bg-lime px-6 py-3 text-base font-bold text-ground">Search</button>
        </form>
        <div className="flex flex-wrap gap-2">
          <Link href={link()} className={`rounded-full px-4 py-2 font-semibold ${!city ? "bg-lime text-ground" : "border border-[#727272]"}`}>All</Link>
          {CITIES.map((c) => (
            <Link key={c} href={link(c)} className={`rounded-full px-4 py-2 font-semibold ${city === c ? "bg-lime text-ground" : "border border-[#727272]"}`}>{c}</Link>
          ))}
        </div>
        <div className="text-base text-muted">{jobs.length === 100 ? "Showing the newest 100 roles" : `${jobs.length} open roles`}</div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-4">
          {jobs.length === 0 && <div className="rounded-xl bg-card p-5 text-muted">No open jobs match yet. Try another city or search.</div>}
          {jobs.map((j) => (
            <div key={j.id} className="flex flex-col gap-2 rounded-xl bg-card p-5">
              <div className="text-xl font-bold">{j.title}</div>
              <div className="text-base text-muted">{j.company} · {j.city ?? "Anywhere"}{j.workMode ? ` · ${j.workMode}` : ""}</div>
              {postedLabel(j.postedAt) && <div className="text-sm text-muted">{postedLabel(j.postedAt)}</div>}
              <div className="mt-2 flex flex-wrap gap-2">
                <Link href={`/map/${j.slug}?job=${j.id}`} className="rounded-full bg-lime px-4 py-2 text-base font-bold text-ground">See routes in</Link>
                <Link href={`/referrals?company=${j.slug}`} className="rounded-full border border-[#727272] px-4 py-2 text-base font-semibold">Ask for referral</Link>
                {j.applyUrl && (
                  <a href={j.applyUrl} target="_blank" rel="noopener noreferrer" className="rounded-full border border-[#727272] px-4 py-2 text-base font-semibold">Apply ↗</a>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
