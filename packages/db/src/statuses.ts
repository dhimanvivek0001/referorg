/** Safe to import from browser code (no database driver here). */
export const TRACKED_STATUSES = ["applied", "acknowledged", "interview", "offer", "hired", "rejected", "closed"] as const;
export type TrackedStatus = (typeof TRACKED_STATUSES)[number];

export const REJECTION_CATEGORIES = [
  "skills_gap", "experience_level", "domain_mismatch", "logistics", "salary",
  "stronger_shortlist", "role_status", "resume_clarity", "interview_stage",
] as const;

type Category = (typeof REJECTION_CATEGORIES)[number];

/** Broad reasons (level 1). Shown to employers as the first choice and to candidates as the headline. */
export const REJECTION_LABELS: Record<Category, string> = {
  skills_gap: "Skills",
  experience_level: "Experience level",
  domain_mismatch: "Industry fit",
  logistics: "Logistics",
  salary: "Compensation",
  stronger_shortlist: "Competition",
  role_status: "Role status",
  resume_clarity: "Application / CV",
  interview_stage: "Interview",
};

export type RejectionTag = { id: string; label: string; tip: string };

/**
 * Specific tags (level 2) inside each broad reason. The employer picks 1–3; each comes with a tip for the candidate.
 * Never add tags about age, gender, marriage, health, religion, caste or family gaps: they're discriminatory and can't be used.
 * Tag ids are stored in the database, so rename labels freely but never reuse or change an id.
 */
export const REJECTION_TAGS: Record<Category, RejectionTag[]> = {
  skills_gap: [
    { id: "must_have_skill", label: "Missing a must-have skill", tip: "Re-read the job's must-haves and build the missing one with a small, real project you can show." },
    { id: "tools", label: "Tools / software", tip: "Name the exact tools you've used (and for what) so screeners can match them to the job." },
    { id: "technical_depth", label: "Technical depth", tip: "Show one piece of work end to end: the problem, what you built and the result." },
    { id: "qualification", label: "Required qualification", tip: "Check if a short certification closes this gap, and list it as soon as you're enrolled." },
    { id: "communication", label: "Written communication", tip: "Tighten your CV and messages: short sentences, results first, no jargon." },
    { id: "stakeholders", label: "Stakeholder / leadership skills", tip: "Add examples where you influenced decisions or led people without formal authority." },
  ],
  experience_level: [
    { id: "too_junior", label: "Needs more years in a similar role", tip: "Target roles one level closer to your current experience, then step up in 12–18 months." },
    { id: "more_senior_than_role", label: "Role is more junior than your experience", tip: "Aim for roles that match your level; explain clearly if you want a step back and why." },
    { id: "no_people_mgmt", label: "No people-management experience", tip: "Show any mentoring, team leading or project leading, even informal." },
    { id: "hands_on", label: "Needs more hands-on work", tip: "Add recent examples where you did the work yourself, not only managed it." },
    { id: "scope", label: "Scope of past work was smaller", tip: "Quantify scope: budget, users, revenue or team size you were responsible for." },
  ],
  domain_mismatch: [
    { id: "industry", label: "No experience in our industry", tip: "Learn the industry's key terms and metrics, and mention any related clients or projects." },
    { id: "business_model", label: "Different business model (B2B / B2C)", tip: "Highlight work that transfers to their model, e.g. sales cycles for B2B, scale for B2C." },
    { id: "company_stage", label: "Company size / stage mismatch", tip: "Show you can work at their pace: scrappy wins for startups, process and scale for large firms." },
    { id: "market", label: "Different market or customers", tip: "Mention any exposure to their customers or region, and how you'd ramp up fast." },
  ],
  logistics: [
    { id: "location", label: "Location / relocation", tip: "State your city and whether you'll relocate at the top of your CV." },
    { id: "notice_period", label: "Notice period too long", tip: "Say if your notice period is negotiable or if you can buy it out." },
    { id: "work_permit", label: "Work permit / visa", tip: "Put your work authorisation clearly on your CV and apply where it's accepted." },
    { id: "work_mode", label: "Office / remote / hybrid", tip: "Filter jobs by work mode so you only apply where it suits you." },
    { id: "start_date", label: "Start date", tip: "Give a clear earliest start date when you apply." },
  ],
  salary: [
    { id: "above_budget", label: "Expectation above our budget", tip: "Ask for the salary band early and give a range, not one number." },
    { id: "structure", label: "Pay structure mismatch", tip: "Ask how fixed, variable and benefits are split before the final round." },
  ],
  stronger_shortlist: [
    { id: "more_relevant", label: "Another candidate was more relevant", tip: "You met the bar. Tailor your CV's top third to each job's top 3 needs." },
    { id: "internal_candidate", label: "Internal candidate chosen", tip: "Nothing to fix. Ask to be considered for the next opening." },
    { id: "close_call", label: "Very close call", tip: "Stay in touch with the recruiter; close calls often get the next role." },
  ],
  role_status: [
    { id: "filled", label: "Position filled", tip: "Nothing to fix. Follow the company: we'll alert you when similar roles open." },
    { id: "on_hold", label: "Role on hold / budget freeze", tip: "Nothing to fix. Check back in 2–3 months." },
    { id: "redefined", label: "Role changed or redefined", tip: "Ask the recruiter what the new role needs; you may fit it." },
  ],
  resume_clarity: [
    { id: "impact_unclear", label: "Results not clear", tip: "Start bullets with outcomes: numbers, % and money saved or made." },
    { id: "relevance_unclear", label: "Relevant experience hard to find", tip: "Move the most relevant experience to the top and cut unrelated detail." },
    { id: "format", label: "Too long / hard to scan", tip: "Use a one-column layout and keep it to 1–2 pages." },
    { id: "samples", label: "No portfolio / work samples", tip: "Add one link to real work: a project, dashboard, case study or writing sample." },
    { id: "generic", label: "Answers or cover note too generic", tip: "Name one thing about this team or product and how you'd help with it." },
  ],
  interview_stage: [
    { id: "case_technical", label: "Case / technical round", tip: "Practise this company's round format with 3 timed mock questions." },
    { id: "examples", label: "Examples lacked results", tip: "Prepare 5 stories: situation, what you did, measurable result." },
    { id: "role_understanding", label: "Understanding of the role or company", tip: "Before interviews, write 3 lines on what the team does and how you'd add value in 90 days." },
    { id: "clarity", label: "Answers weren't clear or structured", tip: "Answer in 3 parts: headline first, then 2 supporting points." },
    { id: "ways_of_working", label: "How you'd work with the team", tip: "Give examples of how you handle feedback, deadlines and disagreements." },
  ],
};

export const MAX_REJECTION_TAGS = 3;

/** Looks up tags by id (unknown ids are skipped, e.g. after a tag is retired). */
export function tagsFor(category: Category, ids: string[]) {
  const all = REJECTION_TAGS[category] ?? [];
  return ids.map((id) => all.find((t) => t.id === id)).filter((t): t is RejectionTag => Boolean(t));
}
