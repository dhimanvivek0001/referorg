/**
 * ReferOrg's four AI features. Each one works without an API key (rule-based fallback),
 * so the app never breaks; with a key, Claude does the real reading and writing.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { REJECTION_CATEGORIES } from "@referorg/db/statuses";
import { GUARD, MODELS, callTool, fence, getClient, type LlmClient, type Usage } from "./client";

export type Engine = { engine: string; usage: Usage | null };
const RULES: Engine = { engine: "rules", usage: null };
const claude = (u: Usage): Engine => ({ engine: `claude:${u.model}`, usage: u });

/** Fingerprint of the inputs, so a saved result is reused until the CV or job changes. */
export const inputHash = (...parts: string[]) => createHash("sha256").update(parts.join("\u0000")).digest("hex").slice(0, 32);

// ---------------- skills dictionary for the no-key fallback ----------------
const SKILLS = [
  "sql", "python", "pandas", "power bi", "tableau", "excel", "vba", "dbt", "a/b testing", "experimentation",
  "ga4", "google analytics", "salesforce", "hubspot", "mixpanel", "amplitude", "alteryx", "dashboard",
  "stakeholder", "attribution", "marketing mix", "mmm", "growth", "funnel", "crm", "b2b", "saas", "fintech",
  "payments", "reconciliation", "upi", "pharma", "risk", "reporting", "automation", "generative ai", "leadership",
  "storytelling", "data quality", "requirements",
];
const has = (text: string, skill: string) => new RegExp(`(^|[^a-z])${skill.replace(/[/]/g, "\\/")}([^a-z]|$)`, "i").test(text);

// ---------------- 1. fit score ----------------
export const FitSchema = z.object({
  score: z.number().int().min(0).max(100).describe("0-100: how well the candidate fits this job today"),
  summary: z.string().max(400).describe("One or two plain sentences on the overall fit"),
  strengths: z.array(z.string().max(160)).max(5).describe("Specific matches between CV and job"),
  gaps: z.array(z.string().max(160)).max(5).describe("Specific requirements the CV does not show"),
  missing_keywords: z.array(z.string().max(40)).max(10).describe("Job keywords absent from the CV"),
});
export type Fit = z.infer<typeof FitSchema>;

export function fitByRules(cv: string, job: string): Fit {
  const wanted = SKILLS.filter((s) => has(job, s));
  const matched = wanted.filter((s) => has(cv, s));
  const missing = wanted.filter((s) => !has(cv, s));
  const ratio = wanted.length ? matched.length / wanted.length : 0.5;
  const score = Math.round(Math.min(95, Math.max(20, 30 + ratio * 65)));
  return {
    score,
    summary: wanted.length
      ? `Your CV shows ${matched.length} of the ${wanted.length} skills this job mentions. (Quick keyword estimate; add an AI key for a full reading.)`
      : "Not enough detail in the job description to estimate fit.",
    strengths: matched.slice(0, 5).map((s) => `Mentions ${s}`),
    gaps: missing.slice(0, 5).map((s) => `No clear evidence of ${s}`),
    missing_keywords: missing.slice(0, 10),
  };
}

export async function scoreFit(input: { cv: string; jobTitle: string; jobText: string; company: string }, client: LlmClient | null = getClient()):
  Promise<Fit & Engine> {
  const jobAll = `${input.jobTitle}\n${input.jobText}`;
  if (!client) return { ...fitByRules(input.cv, jobAll), ...RULES };
  const { data, usage } = await callTool(client, {
    model: MODELS.fast, toolName: "report_fit", description: "Report how well the CV fits the job.", schema: FitSchema, maxTokens: 800,
    system: `You are a fair, experienced recruiter scoring candidate-job fit for ReferOrg. ${GUARD}
Score on evidence in the CV only. Do not reward keyword stuffing. Be specific and kind. 85+ means a strong interview candidate; 60-84 plausible; below 60 weak.`,
    user: `Company: ${input.company}\nRole: ${input.jobTitle}\n\n${fence("job", input.jobText)}\n\n${fence("cv", input.cv)}`,
  });
  return { ...data, ...claude(usage) };
}

// ---------------- 2. CV tailoring ----------------
export const TailorSchema = z.object({
  summary_rewrite: z.string().max(600).describe("A rewritten 2-3 line CV summary aimed at this job, using only true facts from the CV"),
  bullets_to_lead_with: z.array(z.string().max(220)).max(5).describe("Existing CV achievements to move to the top, lightly reworded"),
  keywords_to_add: z.array(z.string().max(40)).max(8).describe("Job keywords the CV already supports but does not name"),
  do_not_claim: z.array(z.string().max(120)).max(5).describe("Requirements the CV does not support: do not add these"),
});
export type Tailor = z.infer<typeof TailorSchema>;

export async function tailorCv(input: { cv: string; jobTitle: string; jobText: string }, client: LlmClient | null = getClient()):
  Promise<Tailor & Engine> {
  if (!client) {
    const fit = fitByRules(input.cv, `${input.jobTitle}\n${input.jobText}`);
    return {
      summary_rewrite: "Add an AI key to get a rewritten summary. Meanwhile: open with your years of experience, the job's top skill, and one result with a number.",
      bullets_to_lead_with: [],
      keywords_to_add: [],
      do_not_claim: fit.missing_keywords.slice(0, 5),
      ...RULES,
    };
  }
  const { data, usage } = await callTool(client, {
    model: MODELS.smart, toolName: "tailor_cv", description: "Suggest honest CV edits for this job.", schema: TailorSchema,
    system: `You help job seekers tailor their CV to one job. ${GUARD}
Absolute rule: never invent skills, employers, numbers or titles. Only reword, reorder and name things the CV already shows.
List unsupported requirements under do_not_claim so the candidate stays honest.`,
    user: `Role: ${input.jobTitle}\n\n${fence("job", input.jobText)}\n\n${fence("cv", input.cv)}`,
  });
  return { ...data, ...claude(usage) };
}

// ---------------- 3. outreach draft ----------------
export const DraftSchema = z.object({
  subject: z.string().max(80).describe("Short, plain subject line"),
  body: z.string().max(1200).describe("The message body, under 120 words"),
});
export type Draft = z.infer<typeof DraftSchema>;
export type ContactKind = "role_recruiter" | "hiring_manager" | "team_member" | "department_lead" | "hr_general";

const ASK: Record<ContactKind, string> = {
  role_recruiter: "ask if you can share your CV for this role",
  hiring_manager: "ask for 10 minutes to learn what the team is solving",
  team_member: "ask if they'd review your CV for a possible referral",
  department_lead: "keep it very short; ask who on the team is best to speak to",
  hr_general: "ask to be pointed to the right recruiter",
};

export function draftByRules(input: { candidateName: string; contactName: string; kind: ContactKind; jobTitle: string; company: string }): Draft {
  const first = input.contactName.split(" ")[0];
  const me = input.candidateName.split(" ")[0];
  const asks: Record<ContactKind, string> = {
    role_recruiter: `Could I share my CV with you for this role?`,
    hiring_manager: `Would you have 10 minutes to tell me what the team is focused on this year?`,
    team_member: `Would you be open to reviewing my CV for a possible referral?`,
    department_lead: `Could you point me to the right person on the team?`,
    hr_general: `Could you point me to the recruiter for this role?`,
  };
  return {
    subject: `${input.jobTitle} at ${input.company}`,
    body: `Hi ${first},\n\nI'm applying for the ${input.jobTitle} role at ${input.company} and believe my background fits it well.\n\n${asks[input.kind]}\n\nThanks,\n${me}`,
  };
}

export async function writeDraft(input: {
  candidateName: string; cv: string; contactName: string; contactTitle: string; kind: ContactKind; jobTitle: string; jobText: string; company: string;
}, client: LlmClient | null = getClient()): Promise<Draft & Engine> {
  if (!client) return { ...draftByRules(input), ...RULES };
  const { data, usage } = await callTool(client, {
    model: MODELS.smart, toolName: "write_message", description: "Write one outreach message.", schema: DraftSchema, maxTokens: 700,
    system: `You write short, human outreach messages for job seekers. ${GUARD}
Rules: under 120 words; plain, warm, confident; no flattery, no buzzwords, no emojis; mention one or two specific, true facts from the CV that match the job;
one clear ask; never invent anything; do not tell the recipient about their own company; sign with the candidate's first name.`,
    user: `Candidate: ${input.candidateName}
Recipient: ${input.contactName}, ${input.contactTitle} at ${input.company}
Goal: ${ASK[input.kind]}
Role: ${input.jobTitle}

${fence("job", input.jobText, 6000)}

${fence("cv", input.cv, 8000)}`,
  });
  return { ...data, ...claude(usage) };
}

// ---------------- 4. rejection decoder ----------------
export const DecodeSchema = z.object({
  category: z.enum(REJECTION_CATEGORIES),
  confidence: z.enum(["high", "medium", "low"]),
  explanation: z.string().max(500).describe("Plain explanation of the most likely reason, citing the evidence"),
  tips: z.array(z.string().max(220)).min(2).max(4).describe("Concrete next steps, most important first"),
});
export type Decoded = z.infer<typeof DecodeSchema>;

/** Returns null without an API key: the caller then uses the rule-based estimate. */
export async function decodeRejection(input: { email: string; jobTitle?: string; jobText?: string; cv?: string }, client: LlmClient | null = getClient()):
  Promise<(Decoded & Engine) | null> {
  if (!client) return null;
  const { data, usage } = await callTool(client, {
    model: MODELS.fast, toolName: "decode_rejection", description: "Explain the most likely reason for a job rejection.", schema: DecodeSchema, maxTokens: 700,
    system: `You help job seekers understand rejections. ${GUARD}
Pick the single most likely category. Generic "we regret / other candidates" emails with no other evidence are stronger_shortlist with low confidence.
If a CV and job are given, compare them to make the reason and tips specific. Be honest and encouraging; never guess about protected characteristics.`,
    user: `${fence("email", input.email, 8000)}
${input.jobTitle ? `Role: ${input.jobTitle}\n` : ""}${input.jobText ? fence("job", input.jobText, 6000) : ""}
${input.cv ? fence("cv", input.cv, 8000) : ""}`,
  });
  return { ...data, ...claude(usage) };
}
