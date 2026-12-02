/**
 * AI features + the database: saved fit scores, daily limits and cost logging.
 * Shared by the web app and the background worker so both follow the same rules.
 */
import { and, count, eq, gte } from "drizzle-orm";
import { aiUsage, companies, jobFits, jobs, RuleError, type Db } from "@referorg/db";
import { inputHash, scoreFit, type Engine } from "./features";
import { getClient, type LlmClient } from "./client";

/** Daily AI calls per person per feature. Protects the bill if someone hammers a button or an agent runs often. */
export const DAILY_LIMITS = { fit: 100, tailor: 20, draft: 30, decode: 20 } as const;
export type Feature = keyof typeof DAILY_LIMITS;

export async function usedToday(db: Db, userId: string, feature: Feature) {
  const since = new Date(); since.setHours(0, 0, 0, 0);
  const [r] = await db.select({ n: count() }).from(aiUsage)
    .where(and(eq(aiUsage.userId, userId), eq(aiUsage.feature, feature), gte(aiUsage.createdAt, since)));
  return Number(r.n);
}

export async function assertUnderLimit(db: Db, userId: string, feature: Feature) {
  if ((await usedToday(db, userId, feature)) >= DAILY_LIMITS[feature])
    throw new RuleError("You've reached today's limit for this AI feature. It resets at midnight.");
}

export async function recordUsage(db: Db, userId: string, feature: Feature, e: Engine) {
  if (!e.usage) return; // the rule-based fallback costs nothing
  await db.insert(aiUsage).values({ userId, feature, model: e.usage.model, inputTokens: e.usage.inputTokens, outputTokens: e.usage.outputTokens });
}

export async function getJobForAi(db: Db, jobId: string) {
  const [row] = await db.select({ id: jobs.id, title: jobs.title, description: jobs.description, company: companies.name })
    .from(jobs).innerJoin(companies, eq(companies.id, jobs.companyId)).where(eq(jobs.id, jobId)).limit(1);
  return row ?? null;
}

/** Returns the saved fit if the CV and job haven't changed; otherwise scores again and saves. */
export async function getOrComputeFit(db: Db, userId: string, jobId: string, cv: string, client: LlmClient | null = getClient()) {
  const job = await getJobForAi(db, jobId);
  if (!job) throw new RuleError("Job not found.");
  const jobText = job.description ?? "";
  const hash = inputHash(cv, job.title, jobText);

  const [saved] = await db.select().from(jobFits).where(and(eq(jobFits.userId, userId), eq(jobFits.jobId, jobId))).limit(1);
  if (saved && saved.inputHash === hash) return saved;

  if (client) await assertUnderLimit(db, userId, "fit"); // free rule-based scoring has no limit
  const fit = await scoreFit({ cv, jobTitle: job.title, jobText, company: job.company }, client);
  await recordUsage(db, userId, "fit", fit);
  const values = {
    userId, jobId, score: fit.score, summary: fit.summary, strengths: fit.strengths, gaps: fit.gaps,
    missingKeywords: fit.missing_keywords, inputHash: hash, engine: fit.engine,
  };
  const [row] = await db.insert(jobFits).values(values)
    .onConflictDoUpdate({ target: [jobFits.userId, jobFits.jobId], set: { ...values, createdAt: new Date() } }).returning();
  return row;
}
