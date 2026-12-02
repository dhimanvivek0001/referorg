/** Safe to import from browser code (no database driver here). */
export const TRACKED_STATUSES = ["applied", "acknowledged", "interview", "offer", "hired", "rejected", "closed"] as const;
export type TrackedStatus = (typeof TRACKED_STATUSES)[number];

export const REJECTION_CATEGORIES = [
  "skills_gap", "experience_level", "domain_mismatch", "logistics", "salary",
  "stronger_shortlist", "role_status", "resume_clarity", "interview_stage",
] as const;

/** Plain-language names for rejection reasons (shown to employers and candidates). */
export const REJECTION_LABELS: Record<(typeof REJECTION_CATEGORIES)[number], string> = {
  skills_gap: "Missing key skills",
  experience_level: "Experience level didn't match",
  domain_mismatch: "Industry / domain experience",
  logistics: "Location, notice period or work permit",
  salary: "Salary expectations",
  stronger_shortlist: "Others matched more closely",
  role_status: "Role filled, closed or on hold",
  resume_clarity: "CV didn't show the fit clearly",
  interview_stage: "Interview performance",
};
