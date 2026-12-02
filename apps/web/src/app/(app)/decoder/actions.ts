"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { applications, estimateRejection, REJECTION_TIPS, RuleError, saveRejection, type RejectionCategory } from "@referorg/db";
import { decodeRejection } from "@referorg/ai";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { safely, type ActionResult } from "@/lib/server/action";
import { assertUnderLimit, getJobForAi, getProfile, recordUsage } from "@/lib/server/ai";

export type DecodeResult =
  | { error: string }
  | { category: RejectionCategory; title: string; tips: string[]; explanation: string; confidence: string; ai: boolean };

/** Uses Claude (email + job + your CV) when available, otherwise the rule-based estimate. */
export async function decode(text: string, applicationId?: string): Promise<DecodeResult> {
  const user = await requireUser("/decoder");
  const email = text.slice(0, 8000);
  if (email.trim().length < 20) return { error: "Paste the full rejection email (at least a couple of sentences)." };

  try {
    let jobTitle: string | undefined, jobText: string | undefined;
    if (applicationId) {
      const [app] = await getDb().select().from(applications).where(and(eq(applications.id, applicationId), eq(applications.userId, user.id))).limit(1);
      const job = app ? await getJobForAi(app.jobId) : null;
      if (job) { jobTitle = job.title; jobText = job.description ?? undefined; }
    }
    const cv = (await getProfile(user.id))?.cvText ?? undefined;
    await assertUnderLimit(user.id, "decode");
    const ai = await decodeRejection({ email, jobTitle, jobText, cv });
    if (ai) {
      await recordUsage(user.id, "decode", ai);
      return { category: ai.category, title: REJECTION_TIPS[ai.category].title, tips: ai.tips, explanation: ai.explanation, confidence: ai.confidence, ai: true };
    }
  } catch (e) {
    if (e instanceof RuleError) return { error: e.message };
    console.error("AI decode failed, using rules", e);
  }

  const { category, matched } = estimateRejection(email);
  return {
    category, title: REJECTION_TIPS[category].title, tips: REJECTION_TIPS[category].tips, ai: false, confidence: matched ? "medium" : "low",
    explanation: matched
      ? `Based on the phrase “${matched}”.`
      : "The email is generic, which usually means others matched more closely. Real reasons come when companies use ReferOrg's one-click feedback.",
  };
}

export async function saveToApplication(applicationId: string, category: RejectionCategory, detail: string): Promise<ActionResult> {
  const user = await requireUser("/decoder");
  const res = await safely(() => saveRejection(getDb(), user.id, applicationId, category, detail), "Saved to your tracker.");
  revalidatePath("/decoder");
  revalidatePath("/tracker");
  return res;
}
