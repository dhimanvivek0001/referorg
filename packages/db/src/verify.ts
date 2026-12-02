/**
 * Referrer verification: an employee proves they work at a company by entering a code we email to their work address.
 *
 * Rules
 *  - The email's domain must belong to a company we know (e.g. name@groww.in → Groww). Personal email (gmail etc.) is refused.
 *  - We store only a hash of the 6-digit code. It expires in 15 minutes and allows 5 tries.
 *  - At most 3 codes per person per hour, and 5 per email address per day (stops spamming someone's inbox).
 *  - One work email = one person. Nobody else can verify with an email already used.
 *  - Verification lasts REVERIFY_AFTER_DAYS (180). After that the referrer re-verifies, so people who left the company drop off.
 */
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { and, count, eq, gt, isNotNull, ne, or, sql } from "drizzle-orm";
import type { Db } from "./index";
import { companies, emailVerifications, employerMembers, people, referrers, users } from "./schema";
import { RuleError } from "./services";

export const CODE_TTL_MINUTES = 15;
export const MAX_CODE_ATTEMPTS = 5;
export const MAX_CODES_PER_HOUR = 3;
export const MAX_CODES_PER_EMAIL_PER_DAY = 5;
export const REVERIFY_AFTER_DAYS = 180;

const FREE_EMAIL = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "yahoo.in", "outlook.com", "hotmail.com", "live.com", "msn.com",
  "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "rediffmail.com", "zoho.com", "zohomail.in", "gmx.com",
  "mail.com", "yandex.com", "tutanota.com", "hey.com", "fastmail.com",
]);

/** Date after which a verification still counts. */
export function verifiedSince(now = new Date()) {
  return new Date(now.getTime() - REVERIFY_AFTER_DAYS * 864e5);
}

export function normaliseEmail(raw: string) {
  const email = raw.trim().toLowerCase();
  if (email.length > 254 || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) throw new RuleError("That doesn't look like an email address.");
  return { email, domain: email.split("@")[1] };
}

/** Finds the company whose domain matches the email (also allows sub-domains like in.company.com). */
export async function companyForDomain(db: Db, domain: string) {
  const parts = domain.split(".");
  const candidates = parts.slice(0, -1).map((_, i) => parts.slice(i).join(".")); // in.acme.com → in.acme.com, acme.com
  for (const d of candidates) {
    const [c] = await db.select().from(companies).where(eq(companies.domain, d)).limit(1);
    if (c) return c;
  }
  return null;
}

export type VerifyPurpose = "referrer" | "employer";

/** Employer access shows applicants, so it's only for people who hire. (A later phase adds admin approval on top.) */
const HIRING_TITLE = /\b(recruit\w*|talent|hr|human resources|people (ops|operations|partner)|hiring|manager|head|director|lead|vp|vice president|founder|co-?founder|ceo|cto|coo|cfo|chief|partner|principal)\b/i;
export const looksLikeHiringTitle = (title: string) => HIRING_TITLE.test(title);

const hashCode = (id: string, code: string) => createHash("sha256").update(`${id}:${code}`).digest("hex");

/** Step 1: check the email and create a code. The caller emails the code; we never store it in plain text. */
export async function startWorkEmailVerification(db: Db, input: { userId: string; email: string; jobTitle: string; purpose?: VerifyPurpose }) {
  const purpose: VerifyPurpose = input.purpose ?? "referrer";
  const { email, domain } = normaliseEmail(input.email);
  const jobTitle = input.jobTitle.trim().slice(0, 120);
  if (jobTitle.length < 2) throw new RuleError("Add your job title, e.g. Senior Data Analyst.");
  if (purpose === "employer" && !looksLikeHiringTitle(jobTitle)) {
    throw new RuleError("Employer access is for recruiters, HR and hiring managers. Employees can join as referrers instead.");
  }
  if (FREE_EMAIL.has(domain)) throw new RuleError("Please use your work email, not a personal one like Gmail.");

  const company = await companyForDomain(db, domain);
  if (!company) throw new RuleError(`We don't support ${domain} yet. Tell us your company and we'll add it.`);

  const [already] = purpose === "employer"
    ? await db.select({ id: employerMembers.id }).from(employerMembers).where(and(
        eq(employerMembers.userId, input.userId), eq(employerMembers.companyId, company.id), gt(employerMembers.verifiedAt, verifiedSince()),
      )).limit(1)
    : await db.select({ id: referrers.id }).from(referrers).where(and(
        eq(referrers.userId, input.userId), eq(referrers.companyId, company.id),
        isNotNull(referrers.workEmailVerifiedAt), gt(referrers.workEmailVerifiedAt, verifiedSince()),
      )).limit(1);
  if (already) throw new RuleError(`You're already verified at ${company.name}.`);

  const [taken] = await db.select({ id: people.id }).from(people).where(and(
    eq(people.workEmail, email), eq(people.emailVerified, true), isNotNull(people.claimedByUserId), ne(people.claimedByUserId, input.userId),
  )).limit(1);
  if (taken) throw new RuleError("This work email is already verified by another account.");

  const hourAgo = new Date(Date.now() - 3_600_000);
  const dayAgo = new Date(Date.now() - 864e5);
  const [{ n: perUser }] = await db.select({ n: count() }).from(emailVerifications)
    .where(and(eq(emailVerifications.userId, input.userId), gt(emailVerifications.createdAt, hourAgo)));
  if (Number(perUser) >= MAX_CODES_PER_HOUR) throw new RuleError("Too many codes requested. Please try again in an hour.");
  const [{ n: perEmail }] = await db.select({ n: count() }).from(emailVerifications)
    .where(and(eq(emailVerifications.email, email), gt(emailVerifications.createdAt, dayAgo)));
  if (Number(perEmail) >= MAX_CODES_PER_EMAIL_PER_DAY) throw new RuleError("Too many codes sent to this email today. Try again tomorrow.");

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const [row] = await db.insert(emailVerifications).values({
    userId: input.userId, companyId: company.id, email, jobTitle, purpose, codeHash: "pending",
    expiresAt: new Date(Date.now() + CODE_TTL_MINUTES * 60_000),
  }).returning({ id: emailVerifications.id });
  await db.update(emailVerifications).set({ codeHash: hashCode(row.id, code) }).where(eq(emailVerifications.id, row.id));
  return { verificationId: row.id, code, email, company: { id: company.id, name: company.name, slug: company.slug } };
}

/** Step 2: check the code. On success the person becomes a verified referrer at that company. */
export async function confirmWorkEmail(db: Db, input: { userId: string; verificationId: string; code: string }) {
  const code = input.code.replace(/\D/g, "");
  if (code.length !== 6) throw new RuleError("The code has 6 digits.");

  // Count the try first (outside the success transaction) so wrong guesses always use up an attempt.
  const [v] = await db.update(emailVerifications).set({ attempts: sql`${emailVerifications.attempts} + 1` })
    .where(and(eq(emailVerifications.id, input.verificationId), eq(emailVerifications.userId, input.userId)))
    .returning();
  if (!v) throw new RuleError("That code request wasn't found. Ask for a new code.");
  if (v.usedAt) throw new RuleError("This code was already used.");
  if (v.expiresAt < new Date()) throw new RuleError("This code has expired. Ask for a new one.");
  if (v.attempts > MAX_CODE_ATTEMPTS) throw new RuleError("Too many wrong tries. Ask for a new code.");

  const ok = timingSafeEqual(Buffer.from(hashCode(v.id, code)), Buffer.from(v.codeHash));
  if (!ok) {
    const left = MAX_CODE_ATTEMPTS - v.attempts;
    throw new RuleError(left > 0 ? `Wrong code. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong tries. Ask for a new code.");
  }

  return db.transaction(async (tx) => {
    const used = await tx.update(emailVerifications).set({ usedAt: new Date() })
      .where(and(eq(emailVerifications.id, v.id), sql`${emailVerifications.usedAt} is null`)).returning({ id: emailVerifications.id });
    if (!used.length) throw new RuleError("This code was already used.");

    const [user] = await tx.select().from(users).where(eq(users.id, input.userId));
    const [company] = await tx.select().from(companies).where(eq(companies.id, v.companyId));

    // Link to the person on the company map (claim them if we already had them, else add them).
    const [existing] = await tx.select().from(people).where(and(
      eq(people.companyId, company.id),
      or(eq(people.workEmail, v.email), eq(people.claimedByUserId, user.id)),
    )).limit(1);
    let personId: string;
    if (existing) {
      if (existing.claimedByUserId && existing.claimedByUserId !== user.id) throw new RuleError("This work email is already verified by another account.");
      await tx.update(people).set({ claimedByUserId: user.id, workEmail: v.email, emailVerified: true, title: v.jobTitle })
        .where(eq(people.id, existing.id));
      personId = existing.id;
    } else {
      const [p] = await tx.insert(people).values({
        companyId: company.id, fullName: user.fullName, title: v.jobTitle, workEmail: v.email, emailVerified: true,
        source: "self_claimed", claimedByUserId: user.id,
      }).returning({ id: people.id });
      personId = p.id;
    }

    const now = new Date();
    if (v.purpose === "employer") {
      await tx.insert(employerMembers).values({ userId: user.id, companyId: company.id, jobTitle: v.jobTitle, verifiedAt: now })
        .onConflictDoUpdate({ target: [employerMembers.userId, employerMembers.companyId], set: { verifiedAt: now, jobTitle: v.jobTitle } });
      return { company: { name: company.name, slug: company.slug }, purpose: "employer" as const };
    }
    await tx.insert(referrers).values({ userId: user.id, companyId: company.id, personId, workEmailVerifiedAt: now })
      .onConflictDoUpdate({ target: [referrers.userId, referrers.companyId], set: { personId, workEmailVerifiedAt: now } });
    return { company: { name: company.name, slug: company.slug }, purpose: "referrer" as const };
  });
}
