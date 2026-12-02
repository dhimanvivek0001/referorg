/** Sample data matching the UI designs. Fictional company and people. Safe to re-run. */
import { config } from "dotenv";
import { sql } from "drizzle-orm";
config({ path: "../../.env" });

import { createDb } from "./index";
import { SAMPLE_DESCRIPTIONS } from "./sample-descriptions";
import {
  agents, applications, companies, jobContacts, jobs, orgEdges, people, referrers, users,
} from "./schema";

async function main() {
  const db = createDb();
  await db.execute(sql`truncate users, companies cascade`);

  const [vivek, sneha] = await db.insert(users).values([
    { email: "candidate@example.com", fullName: "Sample Candidate", role: "candidate" },
    { email: "sneha@example.com", fullName: "Sneha Joshi", role: "referrer" },
  ]).returning();

  const [acme] = await db.insert(companies).values({
    slug: "acme-fintech", name: "Acme Fintech", domain: "acme.example", tier: "premium", hqCity: "Pune",
  }).returning();

  const p = await db.insert(people).values([
    { companyId: acme.id, fullName: "Kavya Rao", title: "TA Lead, Tech", department: "Talent acquisition", source: "sample" },
    { companyId: acme.id, fullName: "Priya Nair", title: "Recruiter, Tech Hiring", department: "Talent acquisition", source: "sample", emailVerified: true },
    { companyId: acme.id, fullName: "Arjun Mehta", title: "Director, Data", department: "Data & analytics", source: "sample" },
    { companyId: acme.id, fullName: "Rohan Kulkarni", title: "Analytics Manager", department: "Data & analytics", source: "sample" },
    { companyId: acme.id, fullName: "Sneha Joshi", title: "Senior Data Analyst", department: "Data & analytics", source: "self_claimed", claimedByUserId: sneha.id },
  ]).returning();
  const [kavya, priya, arjun, rohan, snehaP] = p;

  await db.insert(orgEdges).values([
    { companyId: acme.id, managerPersonId: kavya.id, reportPersonId: priya.id, confidence: "confirmed", source: "sample" },
    { companyId: acme.id, managerPersonId: arjun.id, reportPersonId: rohan.id, confidence: "confirmed", source: "sample" },
    { companyId: acme.id, managerPersonId: rohan.id, reportPersonId: snehaP.id, confidence: "likely", source: "sample" },
  ]);

  const [job] = await db.insert(jobs).values({
    companyId: acme.id, slug: "data-analyst-payments", title: "Data Analyst, Payments", city: "Pune",
    workMode: "Hybrid", source: "career_page", applyUrl: "https://acme.example/careers/123",
    postedAt: new Date(Date.now() - 4 * 864e5), description: SAMPLE_DESCRIPTIONS["data-analyst-payments"],
  }).returning();

  await db.insert(jobContacts).values([
    { jobId: job.id, personId: priya.id, kind: "role_recruiter", confidence: "confirmed", evidence: "Posted this role; recruits for payments", rank: 1 },
    { jobId: job.id, personId: snehaP.id, kind: "team_member", confidence: "confirmed", evidence: "Same team; Gold referrer, 2 slots open", rank: 2 },
    { jobId: job.id, personId: rohan.id, kind: "hiring_manager", confidence: "likely", evidence: "Leads the team; likely hiring manager", rank: 3 },
    { jobId: job.id, personId: kavya.id, kind: "hr_general", confidence: "confirmed", evidence: "Fallback if the recruiter is silent", rank: 4 },
    { jobId: job.id, personId: arjun.id, kind: "department_lead", confidence: "unverified", evidence: "Owns the function; contact last", rank: 5 },
  ]);

  await db.insert(referrers).values({
    userId: sneha.id, companyId: acme.id, personId: snehaP.id, tier: "gold", capacity: 5,
    reliabilityScore: "94.00", workEmailVerifiedAt: new Date(), acceptedCount: 17, completedCount: 16,
  });

  // Other companies + jobs so the agents' approval queue has real rows
  const others = await db.insert(companies).values([
    { slug: "northgate-gcc", name: "Northgate GCC", tier: "premium", hqCity: "Pune" },
    { slug: "bluefin-pharma", name: "Bluefin Pharma", tier: "standard", hqCity: "Pune" },
    { slug: "orbit-labs", name: "Orbit Labs", tier: "standard", hqCity: "Bengaluru" },
  ]).returning();
  const otherJobs = await db.insert(jobs).values([
    { companyId: others[0].id, slug: "business-data-analyst", description: SAMPLE_DESCRIPTIONS["business-data-analyst"], title: "Business Data Analyst", city: "Pune", source: "greenhouse" },
    { companyId: others[1].id, slug: "analyst-risk-reporting", description: SAMPLE_DESCRIPTIONS["analyst-risk-reporting"], title: "Analyst, Risk Reporting", city: "Pune", source: "career_page" },
    { companyId: acme.id, slug: "product-marketing-analyst", description: SAMPLE_DESCRIPTIONS["product-marketing-analyst"], title: "Product Marketing Analyst", city: "Pune", source: "career_page" },
    { companyId: others[2].id, slug: "growth-analyst", description: SAMPLE_DESCRIPTIONS["growth-analyst"], title: "Growth Analyst", city: "Remote", source: "lever" },
  ]).returning();

  const createdAgents = await db.insert(agents).values([
    { userId: vivek.id, roleName: "Data Analyst", cities: ["Pune"], minFit: 80, dailyLimit: 5, mode: "ask_first", status: "running" },
    { userId: vivek.id, roleName: "Marketing Analyst", cities: ["Pune", "Bengaluru"], minFit: 90, dailyLimit: 3, mode: "auto", status: "paused" },
    { userId: vivek.id, roleName: "Growth / GTM", cities: ["Remote"], minFit: 85, dailyLimit: 4, mode: "auto", status: "running" },
  ]).returning();
  const [aData, aMkt, aGrowth] = createdAgents;

  await db.insert(applications).values([
    { userId: vivek.id, jobId: otherJobs[0].id, agentId: aData.id, route: "direct", fitScore: 88, status: "awaiting_approval" },
    { userId: vivek.id, jobId: otherJobs[1].id, agentId: aData.id, route: "direct", fitScore: 82, status: "awaiting_approval" },
    { userId: vivek.id, jobId: otherJobs[2].id, agentId: aMkt.id, route: "direct", fitScore: 91, status: "awaiting_approval" },
    { userId: vivek.id, jobId: otherJobs[3].id, agentId: aGrowth.id, route: "direct", fitScore: 86, status: "awaiting_approval" },
  ]);

  console.log("Seeded: 4 companies, 5 people, 5 jobs, 5 contacts, 1 referrer, 3 agents, 4 applications awaiting approval");
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
