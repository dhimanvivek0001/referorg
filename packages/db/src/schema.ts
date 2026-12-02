/**
 * ReferOrg database schema (PostgreSQL, via Drizzle).
 * Every table change goes through a migration: edit this file → `npm run db:generate` → `npm run db:migrate`.
 *
 * Conventions
 * - IDs are UUIDs (safe to expose, easy to shard later).
 * - Money is stored as whole paise (integer) — never floats.
 * - Anything we "know" about a person or link carries a confidence + source, so the UI can show
 *   confirmed vs likely vs unverified and never invents an org chart.
 */
import {
  boolean, index, integer, jsonb, numeric, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

// ---------- enums ----------
export const userRole = pgEnum("user_role", ["candidate", "referrer", "employer_admin", "admin"]);
export const confidence = pgEnum("confidence", ["confirmed", "likely", "unverified"]);
export const companyTier = pgEnum("company_tier", ["standard", "premium", "elite"]);
export const contactKind = pgEnum("contact_kind", [
  "role_recruiter", "hiring_manager", "team_member", "department_lead", "hr_general",
]);
export const referrerTier = pgEnum("referrer_tier", ["bronze", "silver", "gold"]);
export const referralStatus = pgEnum("referral_status", [
  "requested", "accepted", "declined", "submitted", "expired", "refunded", "disputed",
]);
export const escrowStatus = pgEnum("escrow_status", ["none", "held", "released", "refunded"]);
export const paymentKind = pgEnum("payment_kind", ["referral_fee", "subscription", "topup", "employer_fee", "payout"]);
export const paymentStatus = pgEnum("payment_status", ["created", "captured", "failed", "refunded"]);
export const agentStatus = pgEnum("agent_status", ["running", "paused", "stopped"]);
export const agentMode = pgEnum("agent_mode", ["ask_first", "auto"]);
export const applicationStatus = pgEnum("application_status", [
  "queued", "awaiting_approval", "applied", "skipped", "acknowledged", "interview", "offer", "hired", "rejected", "closed",
]);
export const statusSource = pgEnum("status_source", ["confirmed", "self_reported"]);
export const messageStatus = pgEnum("message_status", ["draft", "approved", "sent", "replied", "cancelled"]);
export const rejectionCategory = pgEnum("rejection_category", [
  "skills_gap", "experience_level", "domain_mismatch", "logistics", "salary",
  "stronger_shortlist", "role_status", "resume_clarity", "interview_stage",
]);
export const feedProvider = pgEnum("feed_provider", ["greenhouse", "lever", "ashby"]);
export const introStatus = pgEnum("intro_status", ["requested", "accepted", "declined"]);
export const rejectionSource = pgEnum("rejection_source", ["employer", "ai_estimate"]);

const created = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updated = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

// ---------- people using ReferOrg ----------
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  authUserId: uuid("auth_user_id"),           // Supabase Auth user id (null in demo mode)
  email: text("email").notNull(),
  phone: text("phone"),
  fullName: text("full_name").notNull(),
  role: userRole("role").notNull().default("candidate"),
  createdAt: created(),
}, (t) => [uniqueIndex("users_email_uq").on(t.email), uniqueIndex("users_auth_uq").on(t.authUserId)]);

export const candidateProfiles = pgTable("candidate_profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  headline: text("headline"),
  yearsExperience: integer("years_experience"),
  cities: text("cities").array().notNull().default([]),
  targetRoles: text("target_roles").array().notNull().default([]),
  salaryFloorInr: integer("salary_floor_inr"),
  cvFileKey: text("cv_file_key"),             // pointer to encrypted file in object storage
  cvText: text("cv_text"),                    // plain-text CV the AI reads (user pastes or we extract)
  workAuthorisation: text("work_authorisation"),
  openToPool: boolean("open_to_pool").notNull().default(false), // may employers find me in the near-miss pool?
  updatedAt: updated(),
});

// ---------- companies and their org map ----------
export const companies = pgTable("companies", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull(),               // used in SEO URLs: /map/acme-fintech
  name: text("name").notNull(),
  domain: text("domain"),
  tier: companyTier("tier").notNull().default("standard"),
  hqCity: text("hq_city"),
  createdAt: created(),
}, (t) => [uniqueIndex("companies_slug_uq").on(t.slug), index("companies_domain_idx").on(t.domain)]);

/** People who work at a company (from licensed data, public sources, or self-claimed profiles). */
export const people = pgTable("people", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  fullName: text("full_name").notNull(),
  title: text("title").notNull(),
  department: text("department"),
  workEmail: text("work_email"),
  emailVerified: boolean("email_verified").notNull().default(false), // guessed emails stay false
  source: text("source").notNull(),            // e.g. "licensed:theorg", "career_page", "self_claimed"
  claimedByUserId: uuid("claimed_by_user_id").references(() => users.id, { onDelete: "set null" }),
  hiddenFromMap: boolean("hidden_from_map").notNull().default(false), // employee opt-out
  updatedAt: updated(),
}, (t) => [index("people_company_idx").on(t.companyId)]);

/** Reporting lines. Never shown as "confirmed" unless a reliable source says so. */
export const orgEdges = pgTable("org_edges", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  managerPersonId: uuid("manager_person_id").notNull().references(() => people.id, { onDelete: "cascade" }),
  reportPersonId: uuid("report_person_id").notNull().references(() => people.id, { onDelete: "cascade" }),
  confidence: confidence("confidence").notNull(),
  source: text("source").notNull(),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
}, (t) => [
  uniqueIndex("org_edges_pair_uq").on(t.managerPersonId, t.reportPersonId),
  index("org_edges_company_idx").on(t.companyId),
]);

// ---------- jobs and who matters for each ----------
export const jobs = pgTable("jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  slug: text("slug").notNull(),
  title: text("title").notNull(),
  city: text("city"),
  workMode: text("work_mode"),
  description: text("description"),
  applyUrl: text("apply_url"),                 // official career site only
  source: text("source").notNull(),            // e.g. "greenhouse", "lever", "career_page"
  externalId: text("external_id"),             // the job's id on its source board (null for hand-added jobs)
  postedAt: timestamp("posted_at", { withTimezone: true }),
  closesAt: timestamp("closes_at", { withTimezone: true }),
  isOpen: boolean("is_open").notNull().default(true),
  createdAt: created(),
}, (t) => [
  uniqueIndex("jobs_company_slug_uq").on(t.companyId, t.slug),
  index("jobs_open_city_idx").on(t.isOpen, t.city),
  uniqueIndex("jobs_source_external_uq").on(t.source, t.externalId),
]);

/**
 * Public company job boards we read every few hours (Greenhouse, Lever, Ashby).
 * Only official, public boards: every job keeps its official apply link.
 */
export const jobSources = pgTable("job_sources", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  provider: feedProvider("provider").notNull(),
  boardToken: text("board_token").notNull(),  // e.g. "groww" in boards-api.greenhouse.io/v1/boards/groww/jobs
  enabled: boolean("enabled").notNull().default(true),
  lastFetchedAt: timestamp("last_fetched_at", { withTimezone: true }),
  lastError: text("last_error"),
  lastJobCount: integer("last_job_count"),
  createdAt: created(),
}, (t) => [uniqueIndex("job_sources_board_uq").on(t.provider, t.boardToken)]);

/** The ranked "who to contact first" list for one job. */
export const jobContacts = pgTable("job_contacts", {
  id: uuid("id").primaryKey().defaultRandom(),
  jobId: uuid("job_id").notNull().references(() => jobs.id, { onDelete: "cascade" }),
  personId: uuid("person_id").notNull().references(() => people.id, { onDelete: "cascade" }),
  kind: contactKind("kind").notNull(),
  confidence: confidence("confidence").notNull(),
  evidence: text("evidence").notNull(),        // why this person is linked to the role
  rank: integer("rank").notNull(),
}, (t) => [uniqueIndex("job_contacts_uq").on(t.jobId, t.personId)]);

// ---------- referral marketplace ----------
export const referrers = pgTable("referrers", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  companyId: uuid("company_id").notNull().references(() => companies.id),
  personId: uuid("person_id").references(() => people.id),
  workEmailVerifiedAt: timestamp("work_email_verified_at", { withTimezone: true }),
  tier: referrerTier("tier").notNull().default("bronze"),
  capacity: integer("capacity").notNull().default(5),        // max active requests
  reliabilityScore: numeric("reliability_score", { precision: 5, scale: 2 }),
  freeOnly: boolean("free_only").notNull().default(false),   // takes no money, ever
  acceptedCount: integer("accepted_count").notNull().default(0),
  completedCount: integer("completed_count").notNull().default(0),
  createdAt: created(),
}, (t) => [uniqueIndex("referrers_user_company_uq").on(t.userId, t.companyId)]);

/**
 * One-time codes we email to prove someone works at a company. We store only a hash of the code,
 * it expires in 15 minutes, and allows 5 tries.
 */
export const emailVerifications = pgTable("email_verifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  jobTitle: text("job_title").notNull(),
  purpose: text("purpose").notNull().default("referrer"), // "referrer" or "employer"
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [index("email_verifications_user_idx").on(t.userId, t.createdAt), index("email_verifications_email_idx").on(t.email, t.createdAt)]);

export const referralRequests = pgTable("referral_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  candidateId: uuid("candidate_id").notNull().references(() => users.id),
  referrerId: uuid("referrer_id").notNull().references(() => referrers.id),
  jobId: uuid("job_id").notNull().references(() => jobs.id),
  status: referralStatus("status").notNull().default("requested"),
  note: text("note"),
  feePaise: integer("fee_paise").notNull().default(0),
  paidWithPoints: integer("paid_with_points").notNull().default(0),
  escrowStatus: escrowStatus("escrow_status").notNull().default("none"),
  proofFileKey: text("proof_file_key"),        // referral-portal screenshot, verified before release
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  index("rr_candidate_idx").on(t.candidateId),
  index("rr_referrer_status_idx").on(t.referrerId, t.status),
]);

export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  kind: paymentKind("kind").notNull(),
  amountPaise: integer("amount_paise").notNull(),
  currency: text("currency").notNull().default("INR"),
  status: paymentStatus("status").notNull().default("created"),
  providerPaymentId: text("provider_payment_id"),   // Razorpay id; unique once present
  providerOrderId: text("provider_order_id"),       // Razorpay order we created before checkout
  referralRequestId: uuid("referral_request_id").references(() => referralRequests.id),
  meta: jsonb("meta"),                              // what the payment is for (referrer, job, note) until it's used
  refundRequestedAt: timestamp("refund_requested_at", { withTimezone: true }), // worker sends the refund
  providerRefundId: text("provider_refund_id"),
  refundedAt: timestamp("refunded_at", { withTimezone: true }),
  paidOutAt: timestamp("paid_out_at", { withTimezone: true }),                 // for payout rows
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  uniqueIndex("payments_provider_uq").on(t.providerPaymentId),
  uniqueIndex("payments_order_uq").on(t.providerOrderId),
  index("payments_refund_idx").on(t.refundRequestedAt),
  index("payments_request_idx").on(t.referralRequestId),
]);

/** Access points: earned by helping, spent on free referral requests. Append-only. */
export const pointsLedger = pgTable("points_ledger", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  delta: integer("delta").notNull(),
  reason: text("reason").notNull(),
  refId: uuid("ref_id"),
  createdAt: created(),
}, (t) => [index("points_user_idx").on(t.userId)]);

// ---------- apply agents ----------
export const agents = pgTable("agents", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  roleName: text("role_name").notNull(),
  cities: text("cities").array().notNull().default([]),
  minFit: integer("min_fit").notNull().default(80),
  dailyLimit: integer("daily_limit").notNull().default(5),
  mode: agentMode("mode").notNull().default("ask_first"),
  status: agentStatus("status").notNull().default("paused"),
  stoppedAt: timestamp("stopped_at", { withTimezone: true }),  // worker checks this before every action
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),  // when the worker last searched for this agent
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index("agents_user_idx").on(t.userId), index("agents_status_idx").on(t.status)]);

export const applications = pgTable("applications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  jobId: uuid("job_id").notNull().references(() => jobs.id),
  agentId: uuid("agent_id").references(() => agents.id, { onDelete: "set null" }),
  route: text("route").notNull(),              // "direct", "referral", "recruiter"
  fitScore: integer("fit_score"),
  status: applicationStatus("status").notNull().default("queued"),
  statusSource: statusSource("status_source").notNull().default("self_reported"),
  appliedAt: timestamp("applied_at", { withTimezone: true }),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  uniqueIndex("applications_user_job_uq").on(t.userId, t.jobId), // never apply twice
  index("applications_user_status_idx").on(t.userId, t.status),
]);

/** Every outreach message is a draft until the user approves it. */
export const outreachMessages = pgTable("outreach_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  personId: uuid("person_id").notNull().references(() => people.id),
  jobId: uuid("job_id").references(() => jobs.id),
  channel: text("channel").notNull(),
  body: text("body").notNull(),
  status: messageStatus("status").notNull().default("draft"),
  followUpCount: integer("follow_up_count").notNull().default(0), // capped at 2
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [index("outreach_user_idx").on(t.userId)]);

export const rejectionReasons = pgTable("rejection_reasons", {
  id: uuid("id").primaryKey().defaultRandom(),
  applicationId: uuid("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
  category: rejectionCategory("category").notNull(),
  detail: text("detail"),
  source: rejectionSource("source").notNull(), // employer-given or AI estimate (labelled in UI)
  givenByUserId: uuid("given_by_user_id").references(() => users.id, { onDelete: "set null" }), // employer who gave it
  nearMiss: boolean("near_miss").notNull().default(false), // "strong candidate, just missed": feeds the near-miss pool
  tags: text("tags").array().notNull().default([]), // specific tags inside the broad category (see REJECTION_TAGS)
  createdAt: created(),
}, (t) => [index("rejections_application_idx").on(t.applicationId)]);

/** Cached AI fit score per person per job. Recomputed when the CV or job changes (hash). */
export const jobFits = pgTable("job_fits", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  jobId: uuid("job_id").notNull().references(() => jobs.id, { onDelete: "cascade" }),
  score: integer("score").notNull(),
  summary: text("summary").notNull(),
  strengths: jsonb("strengths").$type<string[]>().notNull().default([]),
  gaps: jsonb("gaps").$type<string[]>().notNull().default([]),
  missingKeywords: jsonb("missing_keywords").$type<string[]>().notNull().default([]),
  inputHash: text("input_hash").notNull(),     // CV + job text fingerprint
  engine: text("engine").notNull(),            // "claude:<model>" or "rules"
  createdAt: created(),
}, (t) => [uniqueIndex("job_fits_user_job_uq").on(t.userId, t.jobId)]);

/** One row per AI call, for daily limits and cost tracking. */
export const aiUsage = pgTable("ai_usage", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  feature: text("feature").notNull(),          // fit | tailor | draft | decode
  model: text("model").notNull(),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  createdAt: created(),
}, (t) => [index("ai_usage_user_day_idx").on(t.userId, t.createdAt)]);

/** In-app messages: new jobs found, refunds, follow-up reminders. dedupeKey stops duplicates when the worker re-runs. */
export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),                // agent_found | refund | follow_up | needs_cv
  title: text("title").notNull(),
  body: text("body"),
  link: text("link"),
  dedupeKey: text("dedupe_key").notNull(),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [
  uniqueIndex("notifications_dedupe_uq").on(t.userId, t.dedupeKey),
  index("notifications_user_unread_idx").on(t.userId, t.readAt),
]);

/**
 * Lease locks for background jobs. A worker "leases" a job for a few minutes; if it crashes, the lease
 * simply expires. Works safely with connection poolers (Supabase/PgBouncer) and many worker copies.
 */
export const jobLocks = pgTable("job_locks", {
  name: text("name").primaryKey(),
  holder: text("holder").notNull(),
  lockedUntil: timestamp("locked_until", { withTimezone: true }).notNull(),
});

// ---------- employer side ----------
/** People who hire at a company (recruiters, HR, hiring managers), verified by work email. */
export const employerMembers = pgTable("employer_members", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  jobTitle: text("job_title").notNull(),
  verifiedAt: timestamp("verified_at", { withTimezone: true }).notNull(),
  createdAt: created(),
}, (t) => [uniqueIndex("employer_members_user_company_uq").on(t.userId, t.companyId)]);

/** An employer asking to meet a near-miss candidate. The candidate's name stays hidden until they accept. */
export const introRequests = pgTable("intro_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  candidateId: uuid("candidate_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  requestedByUserId: uuid("requested_by_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  message: text("message").notNull(),
  status: introStatus("status").notNull().default("requested"),
  respondedAt: timestamp("responded_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [
  uniqueIndex("intro_company_candidate_uq").on(t.companyId, t.candidateId), // one ask per company per person
  index("intro_candidate_idx").on(t.candidateId, t.status),
]);
