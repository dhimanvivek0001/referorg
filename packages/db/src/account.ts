/**
 * The person's rights over their data (India's DPDP Act 2023): see it, take it, erase it.
 *
 * Deleting an account ERASES personal data: name, email, phone, CV, profile, applications, agents, messages,
 * AI history, notifications and intros. Payment and referral records are KEPT but anonymised
 * ("Deleted user"), because tax and accounting law requires keeping financial records.
 * Open referral requests are cancelled and refunded first.
 */
import { and, eq, inArray, or } from "drizzle-orm";
import type { Db } from "./index";
import {
  agents, aiUsage, applications, candidateProfiles, emailVerifications, employerMembers, introRequests, jobFits, jobs,
  companies, notifications, outreachMessages, payments, people, pointsLedger, referralRequests, referrers, rejectionReasons, users,
} from "./schema";
import { notify, refundRequest } from "./services";

const ACTIVE = ["requested", "accepted"] as const;

/** Everything we hold about this person, as plain JSON they can download. */
export async function exportUserData(db: Db, userId: string) {
  const [user] = await db.select({ email: users.email, fullName: users.fullName, phone: users.phone, createdAt: users.createdAt })
    .from(users).where(eq(users.id, userId));
  const [profile] = await db.select().from(candidateProfiles).where(eq(candidateProfiles.userId, userId));
  const myApps = await db.select({ id: applications.id, job: jobs.title, company: companies.name, status: applications.status,
    route: applications.route, appliedAt: applications.appliedAt, updatedAt: applications.updatedAt })
    .from(applications).innerJoin(jobs, eq(jobs.id, applications.jobId)).innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(eq(applications.userId, userId));
  const reasons = myApps.length ? await db.select({ applicationId: rejectionReasons.applicationId, category: rejectionReasons.category,
    tags: rejectionReasons.tags, detail: rejectionReasons.detail, source: rejectionReasons.source, nearMiss: rejectionReasons.nearMiss, createdAt: rejectionReasons.createdAt })
    .from(rejectionReasons).where(inArray(rejectionReasons.applicationId, myApps.map((a) => a.id))) : [];
  const myReferrers = await db.select({ id: referrers.id, company: companies.name, verifiedAt: referrers.workEmailVerifiedAt })
    .from(referrers).innerJoin(companies, eq(companies.id, referrers.companyId)).where(eq(referrers.userId, userId));

  return {
    exportedAt: new Date().toISOString(),
    note: "Everything ReferOrg stores about you. Questions: privacy@referorg.com",
    account: user,
    profile: profile ? { ...profile, userId: undefined } : null,
    applications: myApps.map((a) => ({ ...a, rejectionReasons: reasons.filter((r) => r.applicationId === a.id).map((r) => ({ ...r, applicationId: undefined })) })),
    agents: await db.select({ roleName: agents.roleName, status: agents.status, cities: agents.cities, minFit: agents.minFit, createdAt: agents.createdAt })
      .from(agents).where(eq(agents.userId, userId)),
    referralRequestsSent: await db.select({ status: referralRequests.status, note: referralRequests.note, feePaise: referralRequests.feePaise,
      paidWithPoints: referralRequests.paidWithPoints, createdAt: referralRequests.createdAt })
      .from(referralRequests).where(eq(referralRequests.candidateId, userId)),
    referrerProfiles: myReferrers,
    payments: await db.select({ kind: payments.kind, amountPaise: payments.amountPaise, status: payments.status, createdAt: payments.createdAt, refundedAt: payments.refundedAt })
      .from(payments).where(eq(payments.userId, userId)),
    points: await db.select({ delta: pointsLedger.delta, reason: pointsLedger.reason, createdAt: pointsLedger.createdAt }).from(pointsLedger).where(eq(pointsLedger.userId, userId)),
    outreachMessages: await db.select({ body: outreachMessages.body, status: outreachMessages.status, createdAt: outreachMessages.createdAt })
      .from(outreachMessages).where(eq(outreachMessages.userId, userId)),
    introRequestsReceived: await db.select({ company: companies.name, message: introRequests.message, status: introRequests.status, createdAt: introRequests.createdAt })
      .from(introRequests).innerJoin(companies, eq(companies.id, introRequests.companyId)).where(eq(introRequests.candidateId, userId)),
    notifications: await db.select({ title: notifications.title, body: notifications.body, createdAt: notifications.createdAt })
      .from(notifications).where(eq(notifications.userId, userId)),
  };
}

/** Erase the account. Returns the login id so the caller can also remove the login (Supabase). */
export async function deleteAccount(db: Db, userId: string) {
  return db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    const [user] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
    if (!user) return { authUserId: null };
    const now = new Date();

    // 1. Open referral requests they SENT: cancel and refund.
    const sent = await tx.select().from(referralRequests)
      .where(and(eq(referralRequests.candidateId, userId), inArray(referralRequests.status, [...ACTIVE])));
    for (const r of sent) {
      const escrowStatus = await refundRequest(t, r, "account_deleted");
      await tx.update(referralRequests).set({ status: "refunded", escrowStatus, updatedAt: now }).where(eq(referralRequests.id, r.id));
    }
    await tx.update(referralRequests).set({ note: null }).where(eq(referralRequests.candidateId, userId));

    // 2. Open requests they RECEIVED as a referrer: decline, refund the candidate, tell them.
    const myRefs = await tx.select({ id: referrers.id }).from(referrers).where(eq(referrers.userId, userId));
    if (myRefs.length) {
      const received = await tx.select().from(referralRequests)
        .where(and(inArray(referralRequests.referrerId, myRefs.map((r) => r.id)), inArray(referralRequests.status, [...ACTIVE])));
      for (const r of received) {
        const escrowStatus = await refundRequest(t, r, "referrer_left");
        await tx.update(referralRequests).set({ status: "declined", escrowStatus, updatedAt: now }).where(eq(referralRequests.id, r.id));
        await notify(t, { userId: r.candidateId, kind: "refund", dedupeKey: `referrer-left:${r.id}`, link: "/referrals",
          title: "Your referrer closed their account: refund started", body: "Pick another referrer at the same company." });
      }
      // Keep the rows (referral history points at them) but switch them off.
      await tx.update(referrers).set({ capacity: 0, workEmailVerifiedAt: null, personId: null }).where(eq(referrers.userId, userId));
    }

    // 3. Their spot on company maps: anonymise and hide.
    await tx.update(people).set({ fullName: "Former employee", workEmail: null, emailVerified: false, claimedByUserId: null, hiddenFromMap: true })
      .where(eq(people.claimedByUserId, userId));

    // 4. Everything else that's personal: delete.
    await tx.delete(applications).where(eq(applications.userId, userId)); // rejection reasons go with them
    await tx.delete(agents).where(eq(agents.userId, userId));
    await tx.delete(jobFits).where(eq(jobFits.userId, userId));
    await tx.delete(aiUsage).where(eq(aiUsage.userId, userId));
    await tx.delete(outreachMessages).where(eq(outreachMessages.userId, userId));
    await tx.delete(notifications).where(eq(notifications.userId, userId));
    await tx.delete(emailVerifications).where(eq(emailVerifications.userId, userId));
    await tx.delete(employerMembers).where(eq(employerMembers.userId, userId));
    await tx.delete(introRequests).where(or(eq(introRequests.candidateId, userId), eq(introRequests.requestedByUserId, userId)));
    await tx.delete(pointsLedger).where(eq(pointsLedger.userId, userId));
    await tx.delete(candidateProfiles).where(eq(candidateProfiles.userId, userId));

    // 5. The account row stays only so payment records still add up; nothing identifies the person any more.
    await tx.update(users).set({ email: `deleted+${user.id}@deleted.invalid`, fullName: "Deleted user", phone: null, authUserId: null })
      .where(eq(users.id, userId));
    return { authUserId: user.authUserId };
  });
}
