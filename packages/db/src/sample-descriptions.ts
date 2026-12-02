/** Adds job descriptions to the sample jobs (only where empty). Safe: changes nothing else. */
import { config } from "dotenv";
config({ path: "../../.env" });
import { and, eq, isNull } from "drizzle-orm";
import { createDb, jobs } from "./index";

export const SAMPLE_DESCRIPTIONS: Record<string, string> = {
  "data-analyst-payments": `Data Analyst, Payments (Pune, hybrid). You'll analyse payment flows, success rates and reconciliation breaks for our UPI and card products.
Must have: 2-5 years in analytics, strong SQL, Python (pandas), dashboarding in Power BI or Tableau, stakeholder communication.
Nice to have: dbt, payments reconciliation, fintech or banking domain, A/B testing.
You will: own weekly payment KPIs, build dashboards for ops and product, find root causes of failed transactions, present insights to leadership.`,
  "business-data-analyst": `Business Data Analyst at a global capability centre in Pune. Partner with marketing and sales teams to turn CRM and campaign data into decisions.
Must have: SQL, Excel, Power BI, requirements gathering, 3+ years in a business or marketing analytics role.
Nice to have: Salesforce data, marketing attribution, Alteryx, Python.`,
  "analyst-risk-reporting": `Analyst, Risk Reporting (pharma). Build and automate regulatory and risk reports.
Must have: SQL, Excel/VBA or Python automation, attention to detail, 2+ years reporting experience.
Nice to have: pharma or healthcare domain, Tableau, data quality frameworks.`,
  "product-marketing-analyst": `Product Marketing Analyst. Measure launches, funnels and campaign ROI for B2B fintech products.
Must have: marketing analytics, Google Analytics/GA4, SQL, experimentation, storytelling with data, 3+ years.
Nice to have: B2B SaaS, HubSpot or Salesforce, marketing mix modelling, generative AI tools for content and analysis.`,
  "growth-analyst": `Growth Analyst (remote, India). Own acquisition and activation analytics for a fast-growing startup.
Must have: SQL, product analytics (Mixpanel/Amplitude), A/B testing, Python, growth experiments, 2+ years.
Nice to have: lifecycle marketing, attribution, team leadership, AI automation.`,
};

async function main() {
  const db = createDb();
  let n = 0;
  for (const [slug, description] of Object.entries(SAMPLE_DESCRIPTIONS)) {
    const r = await db.update(jobs).set({ description }).where(and(eq(jobs.slug, slug), isNull(jobs.description))).returning({ id: jobs.id });
    n += r.length;
  }
  console.log(`Added descriptions to ${n} sample jobs.`);
  process.exit(0);
}

if (process.argv[1]?.includes("sample-descriptions")) main().catch((e) => { console.error(e); process.exit(1); });
