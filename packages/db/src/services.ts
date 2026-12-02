/**
 * Business rules live here, not in pages. Web pages, the future worker and the future mobile app
 * all call these same functions, so a rule (e.g. "refund if nobody refers you") exists exactly once.
 */
import { and, count, desc, eq, inArray, isNull, lt, sum } from "drizzle-orm";
import type { Db } from "./index";
import { verifiedSince } from "./verify";
import { razorpayConfigured } from "./razorpay";
import { queueRefundForRequest, recordPayoutForRequest } from "./payments";
import {
  agents, applications, companies, jobs, notifications, outreachMessages, payments, pointsLedger, referralRequests, referrers, rejectionReasons,
} from "./schema";

export const WELCOME_POINTS = 420;
export const REFERRAL_POINTS_COST = 150;
export const REQUEST_TTL_DAYS = 7;
export const FEE_PAISE_BY_TIER = { standard: 9900, premium: 19900, elite: 39900 } as const;
const ACTIVE_REQUEST = ["requested", "accepted"] as const;

/** A rule was broken (shown to the user as a friendly message). */
export class RuleError extends Error {}

// ---------------- points ----------------
export async function pointsBalance(db: Db, userId: string): Promise<number> {
  const [r] = await db.select({ total: sum(pointsLedger.delta) }).from(pointsLedger).where(eq(pointsLedger.userId, userId));
  return Number(r?.total ?? 0);
}

/** Every new account starts with welcome points (enough for 2 free referral requests). */
export async function ensureWelcomePoints(db: Db, userId: string) {
  const [r] = await db.select({ n: count() }).from(pointsLedger).where(eq(pointsLedger.userId, userId));
  if (Number(r.n) === 0) await db.insert(pointsLedger).values({ userId, delta: WELCOME_POINTS, reason: "welcome" });
}

// ---------------- referrals ----------------
type RequestInput = { candidateId: string; referrerId: string; jobId: string; payWith: "points" | "fee"; note?: string };

/** Every rule for a referral request, without saving anything. Used before taking payment, and again when saving. */
export async function checkReferralRequest(db: Db, input: RequestInput) {
  const [ref] = await db.select().from(referrers).where(eq(referrers.id, input.referrerId)).limit(1);
  const [job] = await db.select({ job: jobs, tier: companies.tier }).from(jobs)
    .innerJoin(companies, eq(companies.id, jobs.companyId)).where(eq(jobs.id, input.jobId)).limit(1);
  if (!ref || !job) throw new RuleError("That referrer or job no longer exists.");
  if (!job.job.isOpen) throw new RuleError("This job is closed.");
  if (ref.companyId !== job.job.companyId) throw new RuleError("This referrer works at a different company.");
  if (ref.userId === input.candidateId) throw new RuleError("You can't request a referral from yourself.");
  if (!ref.workEmailVerifiedAt || ref.workEmailVerifiedAt < verifiedSince()) {
    throw new RuleError("This referrer hasn't verified their work email recently. Pick another one.");
  }

  const [{ n: active }] = await db.select({ n: count() }).from(referralRequests)
    .where(and(eq(referralRequests.referrerId, ref.id), inArray(referralRequests.status, [...ACTIVE_REQUEST])));
  if (Number(active) >= ref.capacity) throw new RuleError("This referrer is at capacity right now. Try another one.");

  const [{ n: dup }] = await db.select({ n: count() }).from(referralRequests)
    .where(and(eq(referralRequests.candidateId, input.candidateId), eq(referralRequests.jobId, input.jobId),
      inArray(referralRequests.status, [...ACTIVE_REQUEST, "submitted"])));
  if (Number(dup) > 0) throw new RuleError("You already have a referral request for this job.");

  let feePaise = 0, paidWithPoints = 0;
  if (ref.freeOnly) {
    // Referrer chose to help for free: nothing to pay.
  } else if (input.payWith === "points") {
    const bal = await pointsBalance(db, input.candidateId);
    if (bal < REFERRAL_POINTS_COST) throw new RuleError(`You need ${REFERRAL_POINTS_COST} points (you have ${bal}).`);
    paidWithPoints = REFERRAL_POINTS_COST;
  } else {
    feePaise = FEE_PAISE_BY_TIER[job.tier];
  }
  return { ref, job: job.job, feePaise, paidWithPoints };
}

/**
 * Saves a referral request. A fee needs a captured Razorpay payment (`paymentId`) when Razorpay is set up;
 * without Razorpay keys (development) the fee is recorded as held with no real money.
 */
export async function createReferralRequest(db: Db, input: RequestInput & { paymentId?: string }) {
  return db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    let { feePaise, paidWithPoints } = await checkReferralRequest(t, input);

    let payment: typeof payments.$inferSelect | undefined;
    if (feePaise > 0) {
      if (input.paymentId) {
        [payment] = await tx.select().from(payments).where(eq(payments.id, input.paymentId)).limit(1);
        if (!payment || payment.userId !== input.candidateId || payment.kind !== "referral_fee" || payment.status !== "captured" || payment.referralRequestId) {
          throw new RuleError("Payment not found or already used.");
        }
        feePaise = payment.amountPaise; // what they actually paid
      } else if (razorpayConfigured()) {
        throw new RuleError("Please complete the payment first.");
      }
    } else if (input.paymentId) {
      throw new RuleError("This request doesn't need a payment.");
    }

    const [req] = await tx.insert(referralRequests).values({
      candidateId: input.candidateId, referrerId: input.referrerId, jobId: input.jobId, note: input.note?.slice(0, 1000),
      feePaise, paidWithPoints,
      escrowStatus: feePaise > 0 ? "held" : "none",
      expiresAt: new Date(Date.now() + REQUEST_TTL_DAYS * 864e5),
    }).returning();

    if (payment) await tx.update(payments).set({ referralRequestId: req.id, updatedAt: new Date() }).where(eq(payments.id, payment.id));
    if (paidWithPoints) await tx.insert(pointsLedger).values({ userId: input.candidateId, delta: -paidWithPoints, reason: "referral_request", refId: req.id });
    return req;
  });
}

/** Give money/points back when a referral doesn't happen. */
async function refund(tx: Db, req: typeof referralRequests.$inferSelect, reason: string) {
  if (req.paidWithPoints > 0)
    await tx.insert(pointsLedger).values({ userId: req.candidateId, delta: req.paidWithPoints, reason, refId: req.id });
  if (req.feePaise > 0) await queueRefundForRequest(tx, req); // the worker sends it to Razorpay
  return req.feePaise > 0 ? ("refunded" as const) : req.escrowStatus;
}
/** Exported for account deletion: refunds a request that won't happen. */
export const refundRequest = refund;

export async function referrerRespond(db: Db, input: {
  referrerUserId: string; requestId: string; action: "accept" | "decline" | "submit";
}) {
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ req: referralRequests, ref: referrers }).from(referralRequests)
      .innerJoin(referrers, eq(referrers.id, referralRequests.referrerId))
      .where(and(eq(referralRequests.id, input.requestId), eq(referrers.userId, input.referrerUserId))).limit(1);
    if (!row) throw new RuleError("Request not found.");
    const { req, ref } = row;
    const now = new Date();

    if (input.action === "accept") {
      if (req.status !== "requested") throw new RuleError("This request can't be accepted any more.");
      await tx.update(referralRequests).set({ status: "accepted", updatedAt: now }).where(eq(referralRequests.id, req.id));
      await tx.update(referrers).set({ acceptedCount: ref.acceptedCount + 1 }).where(eq(referrers.id, ref.id));
    } else if (input.action === "decline") {
      if (!["requested", "accepted"].includes(req.status)) throw new RuleError("This request is already closed.");
      const escrowStatus = await refund(tx as unknown as Db, req, "referral_declined");
      await tx.update(referralRequests).set({ status: "declined", escrowStatus, updatedAt: now }).where(eq(referralRequests.id, req.id));
    } else {
      if (req.status !== "accepted") throw new RuleError("Accept the request before marking it submitted.");
      await tx.update(referralRequests)
        .set({ status: "submitted", escrowStatus: req.feePaise > 0 ? "released" : req.escrowStatus, updatedAt: now })
        .where(eq(referralRequests.id, req.id));
      await tx.update(referrers).set({ completedCount: ref.completedCount + 1 }).where(eq(referrers.id, ref.id));
      await recordPayoutForRequest(tx as unknown as Db, req, ref.userId); // what we owe the referrer
      // The candidate now has a referred application in their tracker.
      await tx.insert(applications).values({
        userId: req.candidateId, jobId: req.jobId, route: "referral", status: "applied", statusSource: "confirmed", appliedAt: now,
      }).onConflictDoUpdate({
        target: [applications.userId, applications.jobId],
        set: { route: "referral", status: "applied", statusSource: "confirmed", appliedAt: now, updatedAt: now },
      });
    }
  });
}

/** Requests nobody acted on in time are closed and refunded. Phase 5's worker runs this every hour. */
export async function expireStaleRequests(db: Db) {
  const stale = await db.select().from(referralRequests)
    .where(and(inArray(referralRequests.status, [...ACTIVE_REQUEST]), lt(referralRequests.expiresAt, new Date())));
  for (const req of stale) {
    await db.transaction(async (tx) => {
      const escrowStatus = await refund(tx as unknown as Db, req, "referral_expired");
      await tx.update(referralRequests).set({ status: "expired", escrowStatus, updatedAt: new Date() }).where(eq(referralRequests.id, req.id));
      await notify(tx as unknown as Db, {
        userId: req.candidateId, kind: "refund", dedupeKey: `expired:${req.id}`, link: "/referrals",
        title: req.paidWithPoints ? `Referral request expired: ${req.paidWithPoints} points refunded` : req.feePaise ? "Referral request expired: full refund started" : "Referral request expired",
        body: "Nobody acted within 7 days, so you got everything back. Try another referrer or the recruiter route.",
      });
    });
  }
  return stale.length;
}

// ---------------- agents & applications ----------------
export async function createAgent(db: Db, userId: string, input: {
  roleName: string; cities: string[]; minFit: number; dailyLimit: number; mode: "ask_first" | "auto";
}) {
  const roleName = input.roleName.trim();
  if (roleName.length < 2 || roleName.length > 80) throw new RuleError("Give the role a name (2–80 characters).");
  if (input.minFit < 50 || input.minFit > 100) throw new RuleError("Minimum fit must be between 50 and 100.");
  if (input.dailyLimit < 1 || input.dailyLimit > 20) throw new RuleError("Daily limit must be between 1 and 20.");
  const [{ n }] = await db.select({ n: count() }).from(agents).where(eq(agents.userId, userId));
  if (Number(n) >= 5) throw new RuleError("You can have up to 5 agents.");
  const [a] = await db.insert(agents).values({
    userId, roleName, cities: input.cities.map((c) => c.trim()).filter(Boolean).slice(0, 10),
    minFit: input.minFit, dailyLimit: input.dailyLimit, mode: input.mode, status: "paused",
  }).returning();
  return a;
}

import { TRACKED_STATUSES, type TrackedStatus } from "./statuses";
export { TRACKED_STATUSES, type TrackedStatus };

/**
 * The candidate applied on the company's own site: add it to their tracker.
 * Also turns an agent's waiting/skipped suggestion for the same job into "applied".
 */
export async function markApplied(db: Db, userId: string, jobId: string) {
  const [job] = await db.select({ id: jobs.id }).from(jobs).where(eq(jobs.id, jobId)).limit(1);
  if (!job) throw new RuleError("That job no longer exists.");
  const now = new Date();
  const [existing] = await db.select().from(applications).where(and(eq(applications.userId, userId), eq(applications.jobId, jobId))).limit(1);
  if (existing && !["queued", "awaiting_approval", "skipped"].includes(existing.status)) {
    throw new RuleError("This job is already in your tracker.");
  }
  if (existing) {
    await db.update(applications).set({ status: "applied", appliedAt: now, statusSource: "self_reported", updatedAt: now })
      .where(eq(applications.id, existing.id));
  } else {
    await db.insert(applications).values({ userId, jobId, route: "direct", status: "applied", appliedAt: now, statusSource: "self_reported" });
  }
}

export async function updateApplicationStatus(db: Db, userId: string, applicationId: string, status: TrackedStatus) {
  if (!TRACKED_STATUSES.includes(status)) throw new RuleError("Unknown status.");
  await db.update(applications).set({ status, statusSource: "self_reported", updatedAt: new Date() })
    .where(and(eq(applications.id, applicationId), eq(applications.userId, userId)));
}

// ---------------- rejection decoder ----------------
export type RejectionCategory = typeof rejectionReasons.$inferInsert["category"];

const RULES: { category: RejectionCategory; words: RegExp }[] = [
  { category: "role_status", words: /(position (has been|was) filled|role (has been|was) filled|on hold|no longer (open|available)|internal candidate|closed the (role|position))/i },
  { category: "experience_level", words: /(more (senior|experienced)|years of experience|level of experience|more junior|overqualified|seniority)/i },
  { category: "salary", words: /(salary|compensation|budget|expectations? (are|were) (above|higher))/i },
  { category: "logistics", words: /(relocat|location|visa|work (permit|authori[sz]ation)|notice period|on-?site|commut)/i },
  { category: "skills_gap", words: /(skills?|technical (requirements|fit)|experience with|proficien|knowledge of|certif)/i },
  { category: "domain_mismatch", words: /(industry|domain|sector) (experience|background|knowledge)/i },
  { category: "interview_stage", words: /(interview|assessment|case study|technical round|panel|test)/i },
  { category: "stronger_shortlist", words: /(other candidates|closely (match|matched|aligned)|strong (pool|field)|highly competitive|large number of (applications|applicants))/i },
];

/**
 * Rule-based estimate from the email text. Phase 4 replaces this with Claude reading the email,
 * the job description and your CV together. Always labelled as an estimate in the UI.
 */
export function estimateRejection(text: string): { category: RejectionCategory; matched: string | null } {
  for (const r of RULES) {
    const m = text.match(r.words);
    if (m) return { category: r.category, matched: m[0] };
  }
  // Generic "we regret / decided to move forward with others" emails usually mean a stronger shortlist.
  return { category: "stronger_shortlist", matched: null };
}

export const REJECTION_TIPS: Record<RejectionCategory, { title: string; tips: string[] }> = {
  skills_gap: { title: "Skills gap", tips: ["Compare your CV with the job's must-have skills and add the ones you truly have, in their words.", "Add one project that proves the missing skill (even a small portfolio project).", "Lead with the 3 skills the job lists first."] },
  experience_level: { title: "Experience level", tips: ["Target roles one level closer to your years of experience.", "Show scope: team size, budget, revenue impact.", "For senior roles, highlight leading people or owning outcomes."] },
  domain_mismatch: { title: "Industry / domain", tips: ["Add any work you did with clients in that industry.", "Use the industry's vocabulary in your summary.", "Try companies that sell to that industry first as a bridge."] },
  logistics: { title: "Location, notice period or work permit", tips: ["State your location, notice period and work authorisation at the top of your CV.", "Filter jobs by your city or remote.", "Mention if you can negotiate your notice period."] },
  salary: { title: "Salary expectations", tips: ["Check the role's band before applying and give a range, not a number.", "Leave salary blank in forms when it's optional.", "Ask the recruiter the band early."] },
  stronger_shortlist: { title: "Stronger shortlist", tips: ["You likely met the bar; others matched more closely. Keep going.", "Get a referral next time: referred candidates pass screening far more often.", "Tailor the CV summary to each job's top 3 needs."] },
  role_status: { title: "Role filled, closed or on hold", tips: ["Nothing to fix in your CV.", "Ask to be considered for similar roles at this company.", "Save this company as a target: we'll alert you when it reopens."] },
  resume_clarity: { title: "CV clarity", tips: ["Use a simple one-column layout so screening software can read it.", "Start each bullet with impact: numbers, % and outcomes.", "Cut it to 1–2 pages."] },
  interview_stage: { title: "Interview performance", tips: ["Prepare 5 stories using Situation → Action → Result with numbers.", "Practise the technical or case format of this company.", "Ask for feedback from the recruiter; many will share one line."] },
};

export async function saveRejection(db: Db, userId: string, applicationId: string, category: RejectionCategory, detail: string) {
  const [app] = await db.select().from(applications).where(and(eq(applications.id, applicationId), eq(applications.userId, userId))).limit(1);
  if (!app) throw new RuleError("Application not found.");
  await db.transaction(async (tx) => {
    await tx.insert(rejectionReasons).values({ applicationId, category, detail: detail.slice(0, 2000), source: "ai_estimate" });
    await tx.update(applications).set({ status: "rejected", updatedAt: new Date() }).where(eq(applications.id, applicationId));
  });
}

// ---------------- notifications ----------------
/** Safe to call repeatedly: the same dedupeKey for the same person is only ever stored once. */
export async function notify(db: Db, n: { userId: string; kind: string; title: string; body?: string; link?: string; dedupeKey: string }) {
  await db.insert(notifications).values(n).onConflictDoNothing({ target: [notifications.userId, notifications.dedupeKey] });
}

export async function unreadNotifications(db: Db, userId: string, limit = 10) {
  return db.select().from(notifications).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
    .orderBy(desc(notifications.createdAt)).limit(limit);
}

export async function markNotificationsRead(db: Db, userId: string) {
  await db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
}

// ---------------- outreach follow-ups ----------------
export const FOLLOW_UP_AFTER_DAYS = 5;
export const MAX_FOLLOW_UPS = 2;

/** The user tells us they sent a message (we don't send on their behalf yet). */
export async function markMessageSent(db: Db, input: { userId: string; personId: string; jobId: string | null; channel: string; body: string }) {
  const [m] = await db.insert(outreachMessages).values({
    userId: input.userId, personId: input.personId, jobId: input.jobId, channel: input.channel,
    body: input.body.slice(0, 4000), status: "sent", approvedAt: new Date(), sentAt: new Date(),
  }).returning();
  return m;
}

export async function updateMessage(db: Db, userId: string, messageId: string, action: "replied" | "followed_up" | "stop") {
  const [m] = await db.select().from(outreachMessages).where(and(eq(outreachMessages.id, messageId), eq(outreachMessages.userId, userId))).limit(1);
  if (!m) throw new RuleError("Message not found.");
  if (action === "replied") await db.update(outreachMessages).set({ status: "replied" }).where(eq(outreachMessages.id, m.id));
  else if (action === "stop") await db.update(outreachMessages).set({ status: "cancelled" }).where(eq(outreachMessages.id, m.id));
  else {
    if (m.followUpCount >= MAX_FOLLOW_UPS) throw new RuleError("You've already followed up twice. Time to try another person.");
    await db.update(outreachMessages).set({ followUpCount: m.followUpCount + 1, sentAt: new Date() }).where(eq(outreachMessages.id, m.id));
  }
}
