/**
 * Real job feeds: reads public company job boards (Greenhouse, Lever, Ashby) and keeps our `jobs` table fresh.
 *
 *  - Only official public boards. Every job keeps its official apply link; we never re-host applications.
 *  - Only jobs in India (or remote-India) are stored, so agents don't drown in US/EU roles.
 *  - Jobs that disappear from a board are marked closed (never deleted, so applications keep their history).
 *  - A failed fetch never closes anything: we only close jobs after a good, complete read of the board.
 */
import { and, eq, inArray, isNotNull, isNull, lt, notInArray, or, sql } from "drizzle-orm";
import type { Db } from "./index";
import { companies, jobSources, jobs } from "./schema";

export type Provider = "greenhouse" | "lever" | "ashby";
export const PROVIDERS: Provider[] = ["greenhouse", "lever", "ashby"];

/** One job, the same shape whichever board it came from. */
export type FeedJob = {
  externalId: string;
  title: string;
  location: string;
  workMode: "remote" | "hybrid" | "onsite" | null;
  description: string;
  applyUrl: string;
  postedAt: Date | null;
};

export function boardUrl(provider: Provider, token: string) {
  const t = encodeURIComponent(token);
  if (provider === "greenhouse") return `https://boards-api.greenhouse.io/v1/boards/${t}/jobs?content=true`;
  if (provider === "lever") return `https://api.lever.co/v0/postings/${t}?mode=json`;
  return `https://api.ashbyhq.com/posting-api/job-board/${t}`;
}

// ---------- turning each board's JSON into FeedJob ----------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };
function decodeEntities(s: string) {
  return s.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, k: string) => ENTITIES[k] ?? _);
}
/** HTML → readable plain text (Greenhouse sends HTML that is itself HTML-escaped). */
export function htmlToText(html: string) {
  const decoded = decodeEntities(decodeEntities(html));
  return decoded
    .replace(/<\s*(br|\/p|\/li|\/h\d|\/div)\s*>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim()
    .slice(0, 20_000);
}

function mode(v: unknown): FeedJob["workMode"] {
  const s = String(v ?? "").toLowerCase();
  if (s.includes("remote")) return "remote";
  if (s.includes("hybrid")) return "hybrid";
  if (s.includes("onsite") || s.includes("on-site") || s.includes("office")) return "onsite";
  return null;
}
function date(v: unknown) {
  if (v == null || v === "") return null;
  const d = new Date(typeof v === "number" ? v : String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

/** Throws if the JSON isn't the shape we expect, so a broken board never closes our jobs by mistake. */
export function parseBoard(provider: Provider, body: unknown): FeedJob[] {
  if (provider === "greenhouse") {
    const list = (body as { jobs?: unknown })?.jobs;
    if (!Array.isArray(list)) throw new Error("Greenhouse reply has no jobs list");
    return list.map((j: any) => ({
      externalId: str(j.id),
      title: str(j.title).trim(),
      location: str(j.location?.name),
      workMode: mode(j.location?.name),
      description: htmlToText(str(j.content)),
      applyUrl: str(j.absolute_url),
      postedAt: date(j.first_published ?? j.updated_at),
    }));
  }
  if (provider === "lever") {
    if (!Array.isArray(body)) throw new Error("Lever reply is not a list");
    return body.map((j: any) => ({
      externalId: str(j.id),
      title: str(j.text).trim(),
      location: [j.categories?.location, ...(j.categories?.allLocations ?? []), j.country].filter(Boolean).join(" · "),
      workMode: mode(j.workplaceType) ?? mode(j.categories?.location),
      description: [str(j.descriptionPlain), ...(j.lists ?? []).map((l: any) => `${str(l.text)}\n${htmlToText(str(l.content))}`), str(j.additionalPlain)]
        .filter(Boolean).join("\n\n").slice(0, 20_000),
      applyUrl: str(j.hostedUrl || j.applyUrl),
      postedAt: date(j.createdAt),
    }));
  }
  const list = (body as { jobs?: unknown })?.jobs;
  if (!Array.isArray(list)) throw new Error("Ashby reply has no jobs list");
  return list
    .filter((j: any) => j.isListed !== false)
    .map((j: any) => ({
      externalId: str(j.id),
      title: str(j.title).trim(),
      location: [j.location, ...(j.secondaryLocations ?? []).map((l: any) => l.location), j.address?.postalAddress?.addressCountry]
        .filter(Boolean).join(" · "),
      workMode: j.isRemote ? "remote" : mode(j.workplaceType),
      description: str(j.descriptionPlain).slice(0, 20_000) || htmlToText(str(j.descriptionHtml)),
      applyUrl: str(j.jobUrl || j.applyUrl),
      postedAt: date(j.publishedAt),
    }));
}

// ---------- India filter ----------

/** Display name → words that mean it. First match wins, so Pune is checked first. */
const CITIES: [string, RegExp][] = [
  ["Pune", /\bpune\b/i],
  ["Mumbai", /\b(mumbai|bombay|navi mumbai|thane)\b/i],
  ["Bengaluru", /\b(bengaluru|bangalore)\b/i],
  ["Hyderabad", /\bhyderabad\b/i],
  ["Chennai", /\bchennai\b/i],
  ["Gurugram", /\b(gurugram|gurgaon)\b/i],
  ["Noida", /\bnoida\b/i],
  ["Delhi", /\b(new delhi|delhi|ncr)\b/i],
  ["Kolkata", /\bkolkata\b/i],
  ["Ahmedabad", /\bahmedabad\b/i],
  ["Jaipur", /\bjaipur\b/i],
  ["Kochi", /\b(kochi|cochin)\b/i],
  ["Chandigarh", /\bchandigarh\b/i],
  ["Indore", /\bindore\b/i],
  ["Coimbatore", /\bcoimbatore\b/i],
];

/** Returns the city we show (e.g. "Pune", "India", "Remote (India)") or null if the job isn't in India. */
export function indiaCity(location: string, workMode: FeedJob["workMode"]): string | null {
  for (const [name, re] of CITIES) if (re.test(location)) return name;
  if (/\b(india|IN)\b/.test(location) || /\bindia\b/i.test(location)) return workMode === "remote" ? "Remote (India)" : "India";
  return null;
}

export function slugify(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "company";
}

// ---------- fetching and saving ----------

export type Fetcher = (url: string) => Promise<unknown>;

export const httpFetcher: Fetcher = async (url) => {
  const res = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "ReferOrgBot/1.0 (+https://referorg.com)" },
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 404) throw new Error("Board not found (check the board name)");
  if (!res.ok) throw new Error(`Board replied ${res.status}`);
  return res.json();
};

export type SyncResult = { source: string; ok: boolean; seen: number; india: number; added: number; closed: number; error?: string };

/** Read one board and bring our jobs in line with it. */
export async function syncSource(db: Db, sourceId: string, fetcher: Fetcher = httpFetcher): Promise<SyncResult> {
  const [src] = await db.select().from(jobSources).where(eq(jobSources.id, sourceId));
  if (!src) throw new Error("Unknown job source");
  const label = `${src.provider}:${src.boardToken}`;

  let feed: FeedJob[];
  try {
    feed = parseBoard(src.provider, await fetcher(boardUrl(src.provider, src.boardToken)));
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? ` (${e.cause.message})` : "";
    const error = e instanceof Error ? (e.name === "TimeoutError" ? "Board took too long to reply" : e.message + cause) : String(e);
    await db.update(jobSources).set({ lastFetchedAt: new Date(), lastError: error.slice(0, 500) }).where(eq(jobSources.id, src.id));
    return { source: label, ok: false, seen: 0, india: 0, added: 0, closed: 0, error };
  }

  const keep = feed
    .filter((j) => j.externalId && j.title && j.applyUrl.startsWith("https://"))
    .map((j) => ({ ...j, city: indiaCity(j.location, j.workMode) }))
    .filter((j): j is FeedJob & { city: string } => j.city !== null);

  let added = 0;
  for (const j of keep) {
    const [row] = await db.insert(jobs).values({
      companyId: src.companyId,
      slug: `${slugify(j.title)}-${slugify(j.externalId).slice(-8)}`,
      title: j.title.slice(0, 200),
      city: j.city,
      workMode: j.workMode,
      description: j.description || null,
      applyUrl: j.applyUrl,
      source: src.provider,
      externalId: j.externalId,
      postedAt: j.postedAt,
      isOpen: true,
    }).onConflictDoUpdate({
      target: [jobs.source, jobs.externalId],
      set: { title: sql`excluded.title`, city: sql`excluded.city`, workMode: sql`excluded.work_mode`,
        description: sql`excluded.description`, applyUrl: sql`excluded.apply_url`, isOpen: true },
    }).returning({ inserted: sql<boolean>`(xmax = 0)` });
    if (row?.inserted) added++;
  }

  // Close jobs from this board that are gone now.
  const liveIds = keep.map((j) => j.externalId);
  const closed = await db.update(jobs).set({ isOpen: false }).where(and(
    eq(jobs.source, src.provider),
    eq(jobs.companyId, src.companyId),
    eq(jobs.isOpen, true),
    liveIds.length ? notInArray(jobs.externalId, liveIds) : sql`true`,
  )).returning({ id: jobs.id });

  await db.update(jobSources).set({ lastFetchedAt: new Date(), lastError: null, lastJobCount: keep.length }).where(eq(jobSources.id, src.id));
  return { source: label, ok: true, seen: feed.length, india: keep.length, added, closed: closed.length };
}

/** Sources not read for `hours` hours (or never). A few seconds' pause between boards keeps us polite. */
export async function syncDueSources(db: Db, opts: { hours?: number; fetcher?: Fetcher; pauseMs?: number } = {}) {
  const hours = opts.hours ?? Math.max(1, Number(process.env.FEED_INTERVAL_HOURS ?? 6));
  const cutoff = new Date(Date.now() - hours * 3_600_000);
  const retryCutoff = new Date(Date.now() - Math.min(hours, 1) * 3_600_000); // failed boards are retried after 1 hour
  const due = await db.select({ id: jobSources.id }).from(jobSources)
    .where(and(eq(jobSources.enabled, true), or(
      isNull(jobSources.lastFetchedAt),
      lt(jobSources.lastFetchedAt, cutoff),
      and(isNotNull(jobSources.lastError), lt(jobSources.lastFetchedAt, retryCutoff)),
    )));
  const results: SyncResult[] = [];
  for (const { id } of due) {
    results.push(await syncSource(db, id, opts.fetcher));
    if (opts.pauseMs ?? 1500) await new Promise((r) => setTimeout(r, opts.pauseMs ?? 1500));
  }
  return results;
}

/** Set the work-email domain for a company (e.g. groww → groww.in), used to verify referrers. */
export async function setCompanyDomain(db: Db, companySlug: string, domain: string) {
  const d = domain.trim().toLowerCase().replace(/^@/, "");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) throw new Error("That doesn't look like a domain, e.g. groww.in");
  const rows = await db.update(companies).set({ domain: d }).where(eq(companies.slug, companySlug)).returning({ name: companies.name });
  if (!rows.length) throw new Error(`No company with slug "${companySlug}". Run: npm run feeds -- list`);
  return rows[0].name;
}

/** Add a company's public board (creates the company if we don't have it yet). */
export async function addSource(db: Db, input: { provider: Provider; boardToken: string; companyName: string; hqCity?: string; domain?: string }) {
  if (!PROVIDERS.includes(input.provider)) throw new Error(`Provider must be one of: ${PROVIDERS.join(", ")}`);
  const token = input.boardToken.trim();
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(token)) throw new Error("Board name can only have letters, numbers, dots, dashes and underscores");
  const name = input.companyName.trim();
  if (!name) throw new Error("Company name is required");

  const slug = slugify(name);
  await db.insert(companies).values({ slug, name, hqCity: input.hqCity ?? null, domain: input.domain ?? null }).onConflictDoNothing();
  if (input.domain) await db.update(companies).set({ domain: input.domain }).where(and(eq(companies.slug, slug), isNull(companies.domain)));
  const [company] = await db.select().from(companies).where(eq(companies.slug, slug));
  const [src] = await db.insert(jobSources).values({ companyId: company.id, provider: input.provider, boardToken: token })
    .onConflictDoUpdate({ target: [jobSources.provider, jobSources.boardToken], set: { enabled: true, companyId: company.id } })
    .returning();
  return { company, source: src };
}

export async function listSources(db: Db) {
  return db.select({
    id: jobSources.id, slug: companies.slug, domain: companies.domain, provider: jobSources.provider, board: jobSources.boardToken, company: companies.name,
    enabled: jobSources.enabled, lastFetchedAt: jobSources.lastFetchedAt, jobs: jobSources.lastJobCount, error: jobSources.lastError,
  }).from(jobSources).innerJoin(companies, eq(companies.id, jobSources.companyId)).orderBy(companies.name);
}

export async function setSourceEnabled(db: Db, ids: string[], enabled: boolean) {
  if (!ids.length) return;
  await db.update(jobSources).set({ enabled }).where(inArray(jobSources.id, ids));
}

/** Boards we checked are live and public. Add your own with: npm run feeds -- add <provider> <board> "<Company>" */
export const STARTER_SOURCES: { provider: Provider; boardToken: string; companyName: string; hqCity: string; domain: string }[] = [
  { provider: "lever", boardToken: "cred", companyName: "CRED", hqCity: "Bengaluru", domain: "cred.club" },
  { provider: "lever", boardToken: "meesho", companyName: "Meesho", hqCity: "Bengaluru", domain: "meesho.com" },
  { provider: "greenhouse", boardToken: "groww", companyName: "Groww", hqCity: "Bengaluru", domain: "groww.in" },
];
