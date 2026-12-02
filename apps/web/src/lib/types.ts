// Core data shapes. These become database tables later (Step 3: Supabase).
export type Confidence = "confirmed" | "likely" | "unverified";

export interface Contact {
  id: string;
  name: string;
  role: string;
  why: string;            // evidence linking them to this vacancy
  confidence: Confidence;
  channel: string;        // verified work email, referral request, etc.
  draft: string;          // AI outreach draft (user approves before send)
}

export interface Route {
  id: string;
  label: string;          // e.g. "Route 1 · Free"
  title: string;
  detail: string;
  meta: string;
  kind: "free" | "paid";
}

export interface TreeNode {
  name: string;
  title: string;
  highlight?: "role-recruiter" | "hiring-manager";
  inferred?: boolean;     // dashed line = inferred, not confirmed
  children?: TreeNode[];
}

export interface CompanyMap {
  applyUrl: string | null;
  otherJobs: { id: string; title: string; city: string | null }[];
  slug: string;
  company: string;
  role: string;
  city: string;
  workMode: string;
  postedDaysAgo: number;
  jobId: string | null;
  fitScore: number | null;   // per-user fit now loads in FitPanel
  routes: Route[];
  contacts: Contact[];
  tree: { label: string; root: TreeNode }[];
}

export type AgentStatus = "running" | "paused" | "stopped";
export type AgentMode = "ask_first" | "auto";

export interface Agent {
  id: string;
  role: string;
  where: string;
  mode: AgentMode;
  minFit: number;
  dailyLimit: number;
  appliedToday: number;
  status: AgentStatus;
}

export interface QueueItem {
  id: string;
  title: string;
  company: string;
  agentId: string;
  fit: number;
}
