"use server";
import { and, eq } from "drizzle-orm";
import { jobContacts, markApplied, markMessageSent, outreachMessages, people, RuleError } from "@referorg/db";
import { revalidatePath } from "next/cache";
import { tailorCv, writeDraft, type ContactKind } from "@referorg/ai";
import { getDb } from "@/lib/server/db";
import { getCurrentUser } from "@/lib/server/auth";
import { assertUnderLimit, getJobForAi, getOrComputeFit, getProfile, recordUsage } from "@/lib/server/ai";

type Gate = { needsLogin: true } | { needsCv: true };

async function gate(): Promise<{ user: { id: string; fullName: string }; cv: string } | Gate> {
  const user = await getCurrentUser();
  if (!user) return { needsLogin: true };
  const p = await getProfile(user.id);
  if (!p?.cvText || p.cvText.length < 200) return { needsCv: true };
  return { user, cv: p.cvText };
}

function fail(e: unknown) {
  if (e instanceof RuleError) return { error: e.message } as const;
  console.error(e);
  return { error: "The AI couldn't answer right now. Please try again in a minute." } as const;
}

export async function fitForJob(jobId: string) {
  const g = await gate();
  if (!("user" in g)) return g;
  try {
    const f = await getOrComputeFit(g.user.id, jobId, g.cv);
    return { score: f.score, summary: f.summary, strengths: f.strengths, gaps: f.gaps, missing: f.missingKeywords, ai: f.engine !== "rules" };
  } catch (e) { return fail(e); }
}

export async function tailorForJob(jobId: string) {
  const g = await gate();
  if (!("user" in g)) return g;
  try {
    const job = await getJobForAi(jobId);
    if (!job) throw new RuleError("Job not found.");
    await assertUnderLimit(g.user.id, "tailor");
    const t = await tailorCv({ cv: g.cv, jobTitle: job.title, jobText: job.description ?? "" });
    await recordUsage(g.user.id, "tailor", t);
    return { summary: t.summary_rewrite, lead: t.bullets_to_lead_with, add: t.keywords_to_add, avoid: t.do_not_claim, ai: t.engine !== "rules" };
  } catch (e) { return fail(e); }
}

export async function draftForContact(jobContactId: string) {
  const g = await gate();
  if (!("user" in g)) return g;
  try {
    const db = getDb();
    const [row] = await db.select({ jc: jobContacts, p: people }).from(jobContacts)
      .innerJoin(people, eq(people.id, jobContacts.personId))
      .where(and(eq(jobContacts.id, jobContactId), eq(people.hiddenFromMap, false))).limit(1);
    if (!row) throw new RuleError("Contact not found.");
    const job = await getJobForAi(row.jc.jobId);
    if (!job) throw new RuleError("Job not found.");
    await assertUnderLimit(g.user.id, "draft");
    const d = await writeDraft({
      candidateName: g.user.fullName, cv: g.cv, contactName: row.p.fullName, contactTitle: row.p.title,
      kind: row.jc.kind as ContactKind, jobTitle: job.title, jobText: job.description ?? "", company: job.company,
    });
    await recordUsage(g.user.id, "draft", d);
    // Saved as a draft. Nothing is ever sent without the user's approval.
    await db.insert(outreachMessages).values({ userId: g.user.id, personId: row.p.id, jobId: job.id, channel: "draft", body: `${d.subject}\n\n${d.body}` });
    return { subject: d.subject, body: d.body, ai: d.engine !== "rules" };
  } catch (e) { return fail(e); }
}

/** The user sent the message themselves (copy-paste). We track it so we can remind them to follow up. */
export async function markSent(jobContactId: string, body: string) {
  const user = await getCurrentUser();
  if (!user) return { needsLogin: true } as const;
  try {
    const db = getDb();
    const [row] = await db.select({ jc: jobContacts, p: people }).from(jobContacts).innerJoin(people, eq(people.id, jobContacts.personId))
      .where(eq(jobContacts.id, jobContactId)).limit(1);
    if (!row) throw new RuleError("Contact not found.");
    await markMessageSent(db, { userId: user.id, personId: row.p.id, jobId: row.jc.jobId, channel: "manual", body });
    return { ok: true, message: `Tracked. We'll remind you to follow up with ${row.p.fullName.split(" ")[0]} in 5 days if there's no reply.` } as const;
  } catch (e) { return fail(e); }
}

/** "I applied" on the company's site → goes into the tracker (and the employer's pipeline). */
export async function markJobApplied(jobId: string): Promise<{ ok: true } | { ok: false; error: string; needsLogin?: boolean }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Log in to track your applications.", needsLogin: true };
  try {
    await markApplied(getDb(), user.id, jobId);
    revalidatePath("/tracker");
    revalidatePath("/agents");
    return { ok: true };
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Couldn't save that. Please try again." };
  }
}
