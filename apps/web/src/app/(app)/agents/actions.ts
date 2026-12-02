"use server";
import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { agents, applications } from "@referorg/db";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";

type Status = "running" | "paused" | "stopped";
const STATUSES: Status[] = ["running", "paused", "stopped"];

/** Pause / resume / stop one agent. Only the owner can change it. */
export async function setAgentStatus(agentId: string, status: Status) {
  if (!STATUSES.includes(status)) throw new Error("Bad status");
  const user = await requireUser("/agents");
  await getDb().update(agents)
    .set({ status, stoppedAt: status === "stopped" ? new Date() : null, updatedAt: new Date() })
    .where(and(eq(agents.id, agentId), eq(agents.userId, user.id)));
  revalidatePath("/agents");
}

/** The big "Stop all agents" / "Resume all" switch. */
export async function setAllAgents(status: "running" | "stopped") {
  const user = await requireUser("/agents");
  await getDb().update(agents)
    .set({ status, stoppedAt: status === "stopped" ? new Date() : null, updatedAt: new Date() })
    .where(eq(agents.userId, user.id));
  revalidatePath("/agents");
}

/**
 * Approve or skip a job an agent found. "apply" marks it applied now;
 * in Phase 5 the worker performs the real submission on the official site.
 */
export async function decideApplication(applicationId: string, decision: "apply" | "skip") {
  const user = await requireUser("/agents");
  await getDb().update(applications)
    .set(decision === "apply"
      ? { status: "applied", appliedAt: new Date(), updatedAt: new Date() }
      : { status: "skipped", updatedAt: new Date() })
    .where(and(
      eq(applications.id, applicationId),
      eq(applications.userId, user.id),
      inArray(applications.status, ["awaiting_approval"]),
    ));
  revalidatePath("/agents");
}

export async function createAgentAction(input: { roleName: string; cities: string; minFit: number; dailyLimit: number; mode: "ask_first" | "auto" }) {
  const { createAgent } = await import("@referorg/db");
  const { safely } = await import("@/lib/server/action");
  const user = await requireUser("/agents");
  const res = await safely(() => createAgent(getDb(), user.id, { ...input, cities: input.cities.split(",") }), "Agent created. It starts paused: press Resume when ready.");
  revalidatePath("/agents");
  return res;
}

/** "Find jobs now": runs this user's agents immediately (same code as the background worker), max once per 2 minutes. */
export async function runAgentsNow() {
  const { max } = await import("drizzle-orm");
  const { runAgentsForUser } = await import("@referorg/ai");
  const { RuleError } = await import("@referorg/db");
  const { safely } = await import("@/lib/server/action");
  const user = await requireUser("/agents");
  const db = getDb();
  let message = "";
  const res = await safely(async () => {
    const [{ last }] = await db.select({ last: max(agents.lastRunAt) }).from(agents).where(eq(agents.userId, user.id));
    if (last && Date.now() - new Date(last).getTime() < 2 * 60_000) throw new RuleError("Agents just ran. Try again in a couple of minutes.");
    const r = await runAgentsForUser(db, user.id);
    if (!r.length) throw new RuleError("No agents are running. Press Resume on one first.");
    if (r.every((x) => x.skipped === "no CV")) throw new RuleError("Add your CV in Profile first so agents can score jobs.");
    const found = r.reduce((s, x) => s + x.found, 0);
    message = found ? `Found ${found} new job${found > 1 ? "s" : ""}. They're in "Waiting for your OK".` : "No new matches right now. Agents also check automatically every 15 minutes.";
  });
  revalidatePath("/agents");
  revalidatePath("/home");
  return res.ok ? { ok: true as const, message } : res;
}
