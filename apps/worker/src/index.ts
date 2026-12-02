/**
 * ReferOrg background worker.
 *   npm run worker        → runs a cycle every WORKER_INTERVAL_MINUTES (default 15) until stopped
 *   npm run worker:once   → runs one cycle and exits (handy for testing, or for a scheduled job)
 *
 * In production this runs as its own small server (e.g. Railway/Render/Fly), separate from the website,
 * so busy agents never slow the site down.
 */
import { config } from "dotenv";
config({ path: "../../.env" });

import { createDb, syncDueSources } from "@referorg/db";
import { acquireLease, getClient, runCycle } from "@referorg/ai";

const minutes = Math.max(1, Number(process.env.WORKER_INTERVAL_MINUTES ?? 15));
const once = process.argv.includes("--once");
const db = createDb();
let stopping = false;
let timer: NodeJS.Timeout | undefined;

async function tick() {
  const started = Date.now();
  // 1) Fresh jobs first (each board at most every FEED_INTERVAL_HOURS), so agents score the newest roles.
  try {
    const release = await acquireLease(db, "job-feeds", 30);
    if (release) {
      try {
        const feeds = await syncDueSources(db);
        for (const f of feeds) console.log(f.ok
          ? `[feeds] ${f.source}: ${f.india} India jobs · ${f.added} new · ${f.closed} closed`
          : `[feeds] ${f.source} failed: ${f.error}`);
      } finally { await release(); }
    }
  } catch (e) {
    console.error("[feeds] failed (will retry next time):", e);
  }
  // 2) Refunds, agents, follow-ups.
  try {
    const r = await runCycle(db);
    const took = ((Date.now() - started) / 1000).toFixed(1);
    if ("skipped" in r) console.log(`[worker] skipped: ${r.skipped}`);
    else console.log(`[worker] cycle done in ${took}s · ${r.users} users with running agents · ${r.found} new jobs queued · ${r.expired} requests refunded · ${r.followUps} follow-ups due · ${r.refunds} refunds sent${r.refundsFailed ? ` (${r.refundsFailed} failed, will retry)` : ""}`);
  } catch (e) {
    console.error("[worker] cycle failed (will retry next time):", e);
  }
  if (once || stopping) process.exit(0);
  timer = setTimeout(tick, minutes * 60_000);
}

function shutdown() {
  if (stopping) return;
  stopping = true;
  console.log("[worker] stopping…");
  if (timer) clearTimeout(timer);
  setTimeout(() => process.exit(0), 5_000).unref(); // let a running cycle finish briefly
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

console.log(`[worker] started · AI: ${getClient() ? "Claude" : "free quick estimates (no ANTHROPIC_API_KEY)"} · every ${minutes} min${once ? " · single run" : ""}`);
void tick();
