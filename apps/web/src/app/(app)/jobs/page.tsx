import Link from "next/link";
import { getOpenJobs } from "@/lib/server/queries2";
import { PageHeader } from "@/components/PageHeader";

export const metadata = { title: "Find jobs — open roles with referral routes | ReferOrg" };
export const revalidate = 300;

export default async function JobsPage({ searchParams }: { searchParams: Promise<{ city?: string }> }) {
  const { city } = await searchParams;
  const jobs = await getOpenJobs(city);
  const cities = ["Pune", "Bengaluru", "Remote"];
  return (
    <>
      <PageHeader eyebrow="Find jobs" title="Open roles, with a route in.">
        Every job links to its company map: the recruiter, the team, and who can refer you.
      </PageHeader>
      <div className="flex flex-col gap-6 px-8 pb-14 pt-2">
        <div className="flex flex-wrap gap-2">
          <Link href="/jobs" className={`rounded-full px-4 py-2 font-semibold ${!city ? "bg-lime text-ground" : "border border-[#727272]"}`}>All</Link>
          {cities.map((c) => (
            <Link key={c} href={`/jobs?city=${c}`} className={`rounded-full px-4 py-2 font-semibold ${city === c ? "bg-lime text-ground" : "border border-[#727272]"}`}>{c}</Link>
          ))}
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-4">
          {jobs.length === 0 && <div className="rounded-xl bg-card p-5 text-muted">No open jobs here yet.</div>}
          {jobs.map((j) => (
            <div key={j.id} className="flex flex-col gap-2 rounded-xl bg-card p-5">
              <div className="text-xl font-bold">{j.title}</div>
              <div className="text-base text-muted">{j.company} · {j.city ?? "Anywhere"}{j.workMode ? ` · ${j.workMode}` : ""}</div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Link href={`/map/${j.slug}`} className="rounded-full bg-lime px-4 py-2 text-base font-bold text-ground">See routes in</Link>
                <Link href={`/referrals?company=${j.slug}`} className="rounded-full border border-[#727272] px-4 py-2 text-base font-semibold">Ask for referral</Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
