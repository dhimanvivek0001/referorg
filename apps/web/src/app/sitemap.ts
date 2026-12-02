import type { MetadataRoute } from "next";
import { and, eq, sql } from "drizzle-orm";
import { companies, jobs } from "@referorg/db";
import { getDb } from "@/lib/server/db";
import { SITE_URL } from "@/lib/site";

export const revalidate = 3600;

/** Public pages + one page per company with open jobs (these bring visitors from Google). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const fixed: MetadataRoute.Sitemap = ["", "/jobs", "/terms", "/privacy"].map((p) => ({ url: `${SITE_URL}${p}`, changeFrequency: "daily" }));
  try {
    const rows = await getDb().selectDistinct({ slug: companies.slug }).from(companies)
      .innerJoin(jobs, and(eq(jobs.companyId, companies.id), eq(jobs.isOpen, true))).where(sql`true`).limit(5000);
    return [...fixed, ...rows.map((r) => ({ url: `${SITE_URL}/map/${r.slug}`, changeFrequency: "daily" as const }))];
  } catch {
    return fixed; // database briefly unavailable: still serve the basics
  }
}
