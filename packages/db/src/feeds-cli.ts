/**
 * Manage job feeds from the terminal.
 *   npm run feeds -- starter                         add the starter companies (CRED, Meesho, Groww)
 *   npm run feeds -- add lever cred "CRED"           add one company's public board
 *   npm run feeds -- list                            show every board and how it did last time
 *   npm run feeds -- sync                            read every board now (ignores the 6-hour wait)
 *   npm run feeds -- off <provider> <board>          stop reading a board (its jobs stay)
 *   npm run feeds -- domain <company-slug> <domain>  set the work-email domain, e.g. domain groww groww.in
 */
import { config } from "dotenv";
config({ path: "../../.env" });
import { and, eq } from "drizzle-orm";
import { createDb, jobSources, addSource, listSources, syncDueSources, setSourceEnabled, setCompanyDomain, STARTER_SOURCES, type Provider } from "./index";

async function main() {
  const [cmd, a, b, c] = process.argv.slice(2);
  const db = createDb();

  if (cmd === "starter") {
    for (const s of STARTER_SOURCES) {
      await addSource(db, s);
      console.log(`✓ added ${s.companyName} (${s.provider}:${s.boardToken}) · work emails @${s.domain}`);
    }
    console.log("Now run: npm run feeds -- sync");
  } else if (cmd === "add") {
    if (!a || !b || !c) throw new Error('Usage: npm run feeds -- add <greenhouse|lever|ashby> <board-name> "<Company Name>"');
    const { company } = await addSource(db, { provider: a as Provider, boardToken: b, companyName: c });
    console.log(`✓ added ${company.name}. Checking the board now…`);
    const [src] = await db.select().from(jobSources).where(and(eq(jobSources.provider, a as Provider), eq(jobSources.boardToken, b)));
    await db.update(jobSources).set({ lastFetchedAt: null }).where(eq(jobSources.id, src.id));
    printResults(await syncDueSources(db, { pauseMs: 0 }));
  } else if (cmd === "list") {
    const rows = await listSources(db);
    if (!rows.length) console.log('No boards yet. Run: npm run feeds -- starter');
    for (const r of rows) {
      const when = r.lastFetchedAt ? r.lastFetchedAt.toISOString().slice(0, 16).replace("T", " ") : "never";
      console.log(`${r.enabled ? "●" : "○"} ${r.company.padEnd(18)} slug ${r.slug.padEnd(16)} @${(r.domain ?? "no domain").padEnd(16)} ${`${r.provider}:${r.board}`.padEnd(24)} last read ${when} · ${r.jobs ?? 0} India jobs${r.error ? ` · ERROR: ${r.error}` : ""}`);
    }
  } else if (cmd === "sync") {
    printResults(await syncDueSources(db, { hours: 0 }));
  } else if (cmd === "domain") {
    if (!a || !b) throw new Error("Usage: npm run feeds -- domain <company-slug> <domain>   e.g. domain groww groww.in");
    console.log(`✓ ${await setCompanyDomain(db, a, b)} work emails: @${b.toLowerCase()}`);
  } else if (cmd === "off") {
    const rows = await db.select().from(jobSources).where(and(eq(jobSources.provider, a as Provider), eq(jobSources.boardToken, b ?? "")));
    await setSourceEnabled(db, rows.map((r) => r.id), false);
    console.log(rows.length ? `✓ stopped reading ${a}:${b}` : "No such board");
  } else {
    console.log("Commands: starter · add · list · sync · off · domain   (see top of packages/db/src/feeds-cli.ts)");
  }
  process.exit(0);
}

function printResults(results: Awaited<ReturnType<typeof syncDueSources>>) {
  if (!results.length) console.log("Nothing to read (no boards yet, or all were read recently).");
  for (const r of results) {
    console.log(r.ok
      ? `✓ ${r.source}: ${r.seen} jobs on the board, ${r.india} in India · ${r.added} new · ${r.closed} closed`
      : `✗ ${r.source}: ${r.error}`);
  }
}

main().catch((e) => { console.error("✗", e instanceof Error ? e.message : e); process.exit(1); });
