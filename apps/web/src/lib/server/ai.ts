import { eq } from "drizzle-orm";
import { candidateProfiles } from "@referorg/db";
import * as runtime from "@referorg/ai";
import type { Engine, Feature } from "@referorg/ai";
import { getDb } from "./db";

// Thin wrappers: the real rules live in packages/ai (shared with the background worker).
export const DAILY_LIMITS = runtime.DAILY_LIMITS;

export async function getProfile(userId: string) {
  const [p] = await getDb().select().from(candidateProfiles).where(eq(candidateProfiles.userId, userId)).limit(1);
  return p ?? null;
}
export const assertUnderLimit = (userId: string, feature: Feature) => runtime.assertUnderLimit(getDb(), userId, feature);
export const recordUsage = (userId: string, feature: Feature, e: Engine) => runtime.recordUsage(getDb(), userId, feature, e);
export const getJobForAi = (jobId: string) => runtime.getJobForAi(getDb(), jobId);
export const getOrComputeFit = (userId: string, jobId: string, cv: string) => runtime.getOrComputeFit(getDb(), userId, jobId, cv);
