import Link from "next/link";
import { companyIntros, employerCompanies, employerPipeline, nearMissPool } from "@referorg/db";
import { requireUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { Card, PageHeader } from "@/components/PageHeader";
import { VerifyForm } from "../referrer/VerifyForm";
import { PipelineRow } from "./PipelineRow";
import { IntroButton } from "./IntroButton";

export const dynamic = "force-dynamic";
export const metadata = { title: "For employers | ReferOrg" };

type Props = { searchParams: Promise<{ tab?: string; company?: string }> };

export default async function EmployerPage({ searchParams }: Props) {
  const user = await requireUser("/employer");
  const { tab, company: slug } = await searchParams;
  const db = getDb();
  const mine = await employerCompanies(db, user.id);

  if (!mine.length) {
    return (
      <>
        <PageHeader eyebrow="For employers" title="Hire pre-referred people. Close the loop in one click.">
          See candidates who applied or were referred through ReferOrg, send real rejection reasons in one click,
          and meet strong near-misses other teams almost hired.
        </PageHeader>
        <div className="flex flex-col gap-6 px-8 pb-14 pt-2">
          <VerifyForm purpose="employer" />
          <Card className="max-w-xl text-base text-muted">
            For recruiters, HR and hiring managers. Verify with your company email. Employees who want to refer people should use the Referrer page instead.
          </Card>
        </div>
      </>
    );
  }

  const company = mine.find((c) => c.slug === slug) ?? mine[0];
  const isPool = tab === "pool";
  const tabLink = (t?: string) => `/employer?${new URLSearchParams({ ...(t ? { tab: t } : {}), company: company.slug })}`;

  return (
    <>
      <PageHeader eyebrow={`Hiring at ${company.name}`} title={isPool ? "Near-miss pool" : "Your ReferOrg pipeline"}>
        {isPool
          ? "Strong candidates other teams marked as \"just missed\", who chose to be found. Names stay hidden until they accept your intro."
          : "Referred candidates first. Every reason you send reaches the candidate with tips, so they improve and your brand looks good."}
      </PageHeader>
      <div className="flex flex-col gap-6 px-8 pb-14 pt-2">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={tabLink()} className={`rounded-full px-4 py-2 font-semibold ${!isPool ? "bg-lime text-ground" : "border border-[#727272]"}`}>Pipeline</Link>
          <Link href={tabLink("pool")} className={`rounded-full px-4 py-2 font-semibold ${isPool ? "bg-lime text-ground" : "border border-[#727272]"}`}>Near-miss pool</Link>
          {mine.length > 1 && mine.map((c) => (
            <Link key={c.id} href={`/employer?company=${c.slug}${isPool ? "&tab=pool" : ""}`}
              className={`ml-1 text-base ${c.id === company.id ? "font-bold text-ink" : "text-muted"}`}>{c.name}</Link>
          ))}
        </div>
        {isPool ? <Pool userId={user.id} companyId={company.id} /> : <Pipeline userId={user.id} companyId={company.id} />}
      </div>
    </>
  );
}

async function Pipeline({ userId, companyId }: { userId: string; companyId: string }) {
  const rows = await employerPipeline(getDb(), userId, companyId);
  if (!rows.length) return <Card className="text-muted">No candidates yet. They appear here when people apply or get referred through ReferOrg.</Card>;
  return (
    <div className="flex flex-col gap-3">
      {rows.map((r) => <PipelineRow key={r.id} row={{ ...r, appliedAt: r.appliedAt?.toISOString() ?? null }} />)}
    </div>
  );
}

async function Pool({ userId, companyId }: { userId: string; companyId: string }) {
  const db = getDb();
  const [pool, intros] = await Promise.all([nearMissPool(db, userId, companyId), companyIntros(db, userId, companyId)]);
  const accepted = intros.filter((i) => i.status === "accepted");
  return (
    <div className="flex flex-col gap-8">
      {accepted.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-[26px] font-extrabold">Accepted intros</h2>
          {accepted.map((i) => (
            <Card key={i.id} className="flex flex-wrap items-center justify-between gap-3">
              <span><b>{i.name}</b>{i.headline ? <span className="text-muted"> · {i.headline}</span> : null}</span>
              <a href={`mailto:${i.email}`} className="font-semibold text-lime underline">{i.email}</a>
            </Card>
          ))}
        </section>
      )}
      <section className="flex flex-col gap-3">
        <h2 className="font-display text-[26px] font-extrabold">Candidates <span className="text-muted">{pool.length}</span></h2>
        <p className="text-base text-muted">Intros are free during the beta.</p>
        {pool.length === 0 && <Card className="text-muted">Nobody in the pool yet. It grows as employers mark near-misses and candidates opt in.</Card>}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(320px,1fr))] gap-4">
          {pool.map((p) => (
            <Card key={p.candidateId} className="flex flex-col gap-2">
              <div className="text-lg font-bold">{p.headline ?? "Candidate"}</div>
              <div className="text-base text-muted">
                {p.years != null ? `${p.years} yrs experience` : "Experience not given"}
                {p.cities.length ? ` · ${p.cities.join(", ")}` : ""}
              </div>
              {p.roles.length > 0 && <div className="text-base">Looking for: {p.roles.join(", ")}</div>}
              <div className="text-base text-gold">Near miss at {p.nearMisses} {p.nearMisses === 1 ? "company" : "companies"} · {p.categories.join(", ")}</div>
              <IntroButton companyId={companyId} candidateId={p.candidateId} status={p.introStatus} />
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
