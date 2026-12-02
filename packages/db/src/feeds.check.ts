/** Checks the job-feed reader with fake board replies (no internet). Run: npm run check-feeds -w @referorg/db (test DB only). */
import { config } from "dotenv";
config({ path: "../../.env" });
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { createDb, jobs, jobSources, addSource, syncSource, syncDueSources, parseBoard, indiaCity, htmlToText, type Fetcher } from "./index";

const gh = (ids: number[]) => ({ jobs: ids.map((id) => ({
  id, title: `Data Analyst ${id}`, absolute_url: `https://job-boards.greenhouse.io/testco/jobs/${id}`,
  location: { name: id === 3 ? "San Francisco, CA" : "Pune, Maharashtra, India" },
  content: "&lt;p&gt;Work with &lt;strong&gt;SQL&lt;/strong&gt; &amp;amp; Python&lt;/p&gt;", updated_at: "2026-11-30T10:00:00Z",
})) });

async function main() {
  // Parsing and filters (no DB)
  assert.equal(htmlToText("&lt;p&gt;SQL &amp;amp; Python&lt;/p&gt;"), "SQL & Python");
  assert.equal(indiaCity("Pune, Maharashtra, India", null), "Pune");
  assert.equal(indiaCity("Bangalore", null), "Bengaluru");
  assert.equal(indiaCity("Remote - India", "remote"), "Remote (India)");
  assert.equal(indiaCity("London, UK", null), null);
  assert.equal(indiaCity("Remote", "remote"), null, "remote with no country is not assumed to be India");
  const lever = parseBoard("lever", [{ id: "a1", text: "Growth Analyst", hostedUrl: "https://jobs.lever.co/x/a1",
    categories: { location: "Mumbai" }, workplaceType: "hybrid", descriptionPlain: "Hi", createdAt: 1764000000000 }]);
  assert.equal(lever[0].workMode, "hybrid");
  assert.ok(lever[0].postedAt instanceof Date);
  const ashby = parseBoard("ashby", { jobs: [{ id: "b1", title: "PM", jobUrl: "https://jobs.ashbyhq.com/x/b1", location: "Pune", isRemote: false, descriptionPlain: "x" },
    { id: "b2", title: "Hidden", jobUrl: "https://jobs.ashbyhq.com/x/b2", location: "Pune", isListed: false }] });
  assert.equal(ashby.length, 1, "unlisted Ashby jobs are skipped");
  assert.throws(() => parseBoard("greenhouse", { error: "nope" }), /no jobs list/);

  // Saving, updating and closing (test DB)
  const db = createDb();
  const { source, company } = await addSource(db, { provider: "greenhouse", boardToken: "testco-check", companyName: "TestCo Check" });
  await db.delete(jobs).where(eq(jobs.companyId, company.id));

  let reply: unknown = gh([1, 2, 3]);
  const fake: Fetcher = async () => reply;

  let r = await syncSource(db, source.id, fake);
  assert.deepEqual([r.ok, r.seen, r.india, r.added, r.closed], [true, 3, 2, 2, 0], "US job skipped, 2 India jobs added");
  const [one] = await db.select().from(jobs).where(and(eq(jobs.source, "greenhouse"), eq(jobs.externalId, "1")));
  assert.equal(one.city, "Pune");
  assert.equal(one.description, "Work with SQL & Python");
  assert.ok(one.applyUrl?.startsWith("https://job-boards.greenhouse.io/"));

  r = await syncSource(db, source.id, fake);
  assert.equal(r.added, 0, "second read adds nothing new");

  reply = gh([2]); // job 1 was taken down
  r = await syncSource(db, source.id, fake);
  assert.equal(r.closed, 1);
  const [closed] = await db.select().from(jobs).where(and(eq(jobs.source, "greenhouse"), eq(jobs.externalId, "1")));
  assert.equal(closed.isOpen, false, "removed job is closed, not deleted");

  reply = gh([1, 2]); // job 1 is back
  r = await syncSource(db, source.id, fake);
  const [reopened] = await db.select().from(jobs).where(and(eq(jobs.source, "greenhouse"), eq(jobs.externalId, "1")));
  assert.equal(reopened.isOpen, true, "re-posted job opens again");

  reply = { error: "board broken" }; // a broken reply must never close jobs
  r = await syncSource(db, source.id, fake);
  assert.equal(r.ok, false);
  const open = await db.select().from(jobs).where(and(eq(jobs.companyId, company.id), eq(jobs.isOpen, true)));
  assert.equal(open.length, 2, "nothing closed after a failed read");
  const [src] = await db.select().from(jobSources).where(eq(jobSources.id, source.id));
  assert.match(src.lastError ?? "", /no jobs list/);

  // Due-ness: just read → not due within 6 hours
  reply = gh([1, 2]);
  const due = await syncDueSources(db, { hours: 6, fetcher: fake, pauseMs: 0 });
  assert.ok(!due.some((d) => d.source === "greenhouse:testco-check"), "recently read board is skipped");

  // Bad board names are refused
  await assert.rejects(addSource(db, { provider: "greenhouse", boardToken: "../etc", companyName: "X" }), /letters, numbers/);

  // Clean up
  await db.delete(jobs).where(eq(jobs.companyId, company.id));
  await db.delete(jobSources).where(eq(jobSources.id, source.id));
  console.log("✓ job feed checks passed");
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
