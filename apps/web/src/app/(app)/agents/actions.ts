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
