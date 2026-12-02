/** Safe to import from browser code (no database driver here). */
export const TRACKED_STATUSES = ["applied", "acknowledged", "interview", "offer", "hired", "rejected", "closed"] as const;
export type TrackedStatus = (typeof TRACKED_STATUSES)[number];

export const REJECTION_CATEGORIES = [
  "skills_gap", "experience_level", "domain_mismatch", "logistics", "salary",
  "stronger_shortlist", "role_status", "resume_clarity", "interview_stage",
] as const;
