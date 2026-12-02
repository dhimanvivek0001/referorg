import { and, count, eq, gte } from "drizzle-orm";
import { aiUsage, candidateProfiles, companies, jobFits, jobs, RuleError } from "@referorg/db";
import { inputHash, scoreFit, type Engine } from "@referorg/ai";
import { getDb } from "./db";

/** Daily AI calls per person per feature. Protects your bill if someone hammers a button. */
export const DAILY_LIMITS = { fit: 100, tailor: 20, draft: 30, decode: 20 } as const;
export type Feature = keyof typeof DAILY_LIMITS;

export async function getProfile(userId: string) {
  const [p] = await getDb().select().from(candidateProfiles).where(eq(candidateProfiles.userId, userId)).limit(1);
  return p ?? null;
}

export async function assertUnderLimit(userId: string, feature: Feature) {
  const since = new Date(); since.setHours(0, 0, 0, 0);
  const [r] = await getDb().select({ n: count() }).from(aiUsage)
    .where(and(eq(aiUsage.userId, userId), eq(aiUsage.feature, feature), gte(aiUsage.createdAt, since)));
  if (Number(r.n) >= DAILY_LIMITS[feature]) throw new RuleError("You've reached today's limit for this AI feature. It resets at midnight.");
}

export async function recordUsage(userId: string, feature: Feature, e: Engine) {
  if (!e.usage) return; // rule-based fallback costs nothing
  await getDb().insert(aiUsage).values({ userId, feature, model: e.usage.model, inputTokens: e.usage.inputTokens, outputTokens: e.usage.outputTokens });
}

export async function getJobForAi(jobId: string) {
  const [row] = await getDb().select({ id: jobs.id, title: jobs.title, description: jobs.description, company: companies.name })
    .from(jobs).innerJoin(companies, eq(companies.id, jobs.companyId)).where(eq(jobs.id, jobId)).limit(1);
  return row ?? null;
}

/** Returns the saved fit if the CV and job haven't changed; otherwise scores again and saves. */
export async function getOrComputeFit(userId: string, jobId: string, cv: string) {
  const db = getDb();
  const job = await getJobForAi(jobId);
  if (!job) throw new RuleError("Job not found.");
  const jobText = job.description ?? "";
  const hash = inputHash(cv, job.title, jobText);

  const [saved] = await db.select().from(jobFits).where(and(eq(jobFits.userId, userId), eq(jobFits.jobId, jobId))).limit(1);
  if (saved && saved.inputHash === hash) return saved;

  await assertUnderLimit(userId, "fit");
  const fit = await scoreFit({ cv, jobTitle: job.title, jobText, company: job.company });
  await recordUsage(userId, "fit", fit);
  const values = {
    userId, jobId, score: fit.score, summary: fit.summary, strengths: fit.strengths, gaps: fit.gaps,
    missingKeywords: fit.missing_keywords, inputHash: hash, engine: fit.engine,
  };
  const [row] = await db.insert(jobFits).values(values)
    .onConflictDoUpdate({ target: [jobFits.userId, jobFits.jobId], set: { ...values, createdAt: new Date() } }).returning();
  return row;
}
