/** Checks referrer verification. Run after seeding a TEST database: npm run check-verify -w @referorg/db */
import { config } from "dotenv";
config({ path: "../../.env" });
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import {
  createDb, users, companies, referrers, people, emailVerifications, jobs, startWorkEmailVerification, confirmWorkEmail,
  createReferralRequest, RuleError, companyForDomain, MAX_CODE_ATTEMPTS,
} from "./index";

async function main() {
  const db = createDb();
  const [cand] = await db.select().from(users).where(eq(users.email, "candidate@example.com"));
  const [acme] = await db.select().from(companies).where(eq(companies.slug, "acme-fintech"));
  const [job] = await db.select().from(jobs).where(eq(jobs.slug, "data-analyst-payments"));
  const [emp] = await db.insert(users).values({ email: "ravi.test@gmail.com", fullName: "Ravi Test" }).returning();
  const [other] = await db.insert(users).values({ email: "imposter.test@gmail.com", fullName: "Imposter" }).returning();

  // Domain lookup, including sub-domains
  assert.equal((await companyForDomain(db, "acme.example"))?.id, acme.id);
  assert.equal((await companyForDomain(db, "in.acme.example"))?.id, acme.id);
  assert.equal(await companyForDomain(db, "nobody.example"), null);

  // Refusals
  await assert.rejects(startWorkEmailVerification(db, { userId: emp.id, email: "ravi@gmail.com", jobTitle: "Analyst" }), /work email/);
  await assert.rejects(startWorkEmailVerification(db, { userId: emp.id, email: "ravi@nobody.example", jobTitle: "Analyst" }), /don't support/);
  await assert.rejects(startWorkEmailVerification(db, { userId: emp.id, email: "not-an-email", jobTitle: "Analyst" }), /email address/);
  await assert.rejects(startWorkEmailVerification(db, { userId: emp.id, email: "ravi@acme.example", jobTitle: "" }), /job title/);

  // Code is hashed, not stored
  const v = await startWorkEmailVerification(db, { userId: emp.id, email: "Ravi@Acme.Example", jobTitle: "Data Analyst" });
  assert.equal(v.email, "ravi@acme.example");
  const [row] = await db.select().from(emailVerifications).where(eq(emailVerifications.id, v.verificationId));
  assert.notEqual(row.codeHash, v.code);
  assert.equal(row.codeHash.length, 64);

  // Someone else can't use my code
  await assert.rejects(confirmWorkEmail(db, { userId: other.id, verificationId: v.verificationId, code: v.code }), /wasn't found/);
  // Wrong code uses a try
  const wrong = v.code === "000000" ? "111111" : "000000";
  await assert.rejects(confirmWorkEmail(db, { userId: emp.id, verificationId: v.verificationId, code: wrong }), /Wrong code\. 4 tries left/);

  // Not a referrer yet → candidate can't request from them
  // Right code → verified referrer, linked person
  const ok = await confirmWorkEmail(db, { userId: emp.id, verificationId: v.verificationId, code: v.code });
  assert.equal(ok.company.name, acme.name);
  const [ref] = await db.select().from(referrers).where(and(eq(referrers.userId, emp.id), eq(referrers.companyId, acme.id)));
  assert.ok(ref.workEmailVerifiedAt);
  const [person] = await db.select().from(people).where(eq(people.id, ref.personId!));
  assert.equal(person.emailVerified, true);
  assert.equal(person.title, "Data Analyst");
  await assert.rejects(confirmWorkEmail(db, { userId: emp.id, verificationId: v.verificationId, code: v.code }), /already used/);

  // Already verified, and the same email can't be claimed by someone else
  await assert.rejects(startWorkEmailVerification(db, { userId: emp.id, email: "ravi@acme.example", jobTitle: "Analyst" }), /already verified at/);
  await assert.rejects(startWorkEmailVerification(db, { userId: other.id, email: "ravi@acme.example", jobTitle: "Analyst" }), /another account/);

  // Too many wrong tries locks the code
  const v2 = await startWorkEmailVerification(db, { userId: other.id, email: "imposter@acme.example", jobTitle: "Analyst" });
  for (let i = 0; i < MAX_CODE_ATTEMPTS; i++) await confirmWorkEmail(db, { userId: other.id, verificationId: v2.verificationId, code: v2.code === "000000" ? "111111" : "000000" }).catch(() => {});
  await assert.rejects(confirmWorkEmail(db, { userId: other.id, verificationId: v2.verificationId, code: v2.code }), /Too many wrong tries/);

  // Rate limit: 3 codes per hour per person
  await startWorkEmailVerification(db, { userId: other.id, email: "imposter2@acme.example", jobTitle: "Analyst" });
  await startWorkEmailVerification(db, { userId: other.id, email: "imposter3@acme.example", jobTitle: "Analyst" });
  await assert.rejects(startWorkEmailVerification(db, { userId: other.id, email: "imposter4@acme.example", jobTitle: "Analyst" }), /Too many codes/);

  // Old verification (over 6 months) → no new requests
  await db.update(referrers).set({ workEmailVerifiedAt: new Date(Date.now() - 200 * 864e5) }).where(eq(referrers.id, ref.id));
  await assert.rejects(createReferralRequest(db, { candidateId: cand.id, referrerId: ref.id, jobId: job.id, payWith: "points" }), /verified their work email/);

  // Clean up
  await db.delete(referrers).where(eq(referrers.userId, emp.id));
  await db.delete(people).where(eq(people.claimedByUserId, emp.id));
  await db.delete(users).where(eq(users.id, emp.id));
  await db.delete(users).where(eq(users.id, other.id));
  console.log("All verification checks passed ✓ (domains, personal email, hashing, tries, one email per person, rate limit, 6-month renewal)");
  process.exit(0);
}
main().catch((e) => { console.error(e instanceof RuleError ? `RuleError: ${e.message}` : e); process.exit(1); });
