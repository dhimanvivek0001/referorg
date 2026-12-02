"use client";
import { useTransition } from "react";
import type { Agent, AgentStatus, QueueItem } from "@/lib/types";
import { decideApplication, setAgentStatus, setAllAgents } from "./actions";
import { NewAgentForm } from "./NewAgentForm";
import { RunNowButton } from "./RunNowButton";

const look: Record<AgentStatus, { pill: string; label: string; btn: string; btnLabel: string; border: string }> = {
  running: { pill: "bg-lime text-ground", label: "Running", btn: "bg-ink", btnLabel: "Pause", border: "border-[#3E5A2A]" },
  paused: { pill: "bg-line text-ink", label: "Paused", btn: "bg-lime", btnLabel: "Resume", border: "border-line" },
  stopped: { pill: "bg-transparent text-muted", label: "Stopped", btn: "bg-lime", btnLabel: "Restart", border: "border-line" },
};

type Props = {
  agents: Agent[];
  queue: QueueItem[];
  stats: { appliedWeek: number; interviews: number };
};

export function AgentsBoard({ agents, queue, stats }: Props) {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<void>) => start(() => { void fn(); });

  const anyRunning = agents.some((a) => a.status === "running");
  const agentName = (id: string) => agents.find((a) => a.id === id)?.role ?? "Agent";

  return (
    <div aria-busy={pending}>
      <header className="dawn flex flex-col gap-3 px-8 pb-10 pt-10">
        <div className="text-base font-bold text-[#E6F0EA]">Apply agents</div>
        <div className="flex flex-wrap items-end gap-6">
          <h1 className="flex-[1_1_480px] font-display text-[clamp(40px,5.5vw,68px)] font-black leading-[1.04] tracking-tight">
            One agent per role. You stay in charge.
          </h1>
          <RunNowButton />
          <button disabled={pending || agents.length === 0} onClick={() => run(() => setAllAgents(anyRunning ? "stopped" : "running"))}
            className={`min-h-[52px] rounded-full border-2 border-ink px-6 text-[17px] font-bold disabled:opacity-60 ${anyRunning ? "text-ink" : "bg-lime text-ground"}`}>
            {anyRunning ? "Stop all agents" : "Resume all agents"}
          </button>
        </div>
        <p className="max-w-3xl text-[#E6F0EA]">
          Running agents search every 15 minutes and put good matches in &ldquo;Waiting for your OK&rdquo;. Nothing is submitted without you: automatic applying turns on only when official career-site connections go live.
        </p>
      </header>

      <div className="flex flex-col gap-12 px-8 pb-14 pt-2">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
          <Stat label="Applied this week" value={String(stats.appliedWeek)} />
          <Stat label="Waiting for your OK" value={String(queue.length)} tone="text-sky" />
          <Stat label="Interviews won" value={String(stats.interviews)} tone="text-gold" />
          <Stat label="Agents running" value={`${agents.filter((a) => a.status === "running").length} / ${agents.length}`} tone="text-lime" />
        </div>

        <section className="flex flex-col gap-4">
          <h2 className="font-display text-[32px] font-extrabold">Your agents</h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-4">
            {agents.map((a) => {
              const l = look[a.status];
              return (
                <div key={a.id} className={`flex flex-col gap-3.5 rounded-2xl border bg-card p-6 ${l.border}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[21px] font-bold">{a.role}</div>
                      <div className="text-base text-muted">{a.where}</div>
                    </div>
                    <span className={`rounded-full px-3 py-1 text-[15px] font-bold ${l.pill}`}>{l.label}</span>
                  </div>
                  <div className="flex flex-col gap-1 text-base">
                    <div><span className="text-muted">Mode:</span> {a.mode === "ask_first" ? "Ask me before each apply" : `Auto-apply when fit is ${a.minFit}+`}</div>
                    <div><span className="text-muted">Only if fit score is</span> {a.minFit}+</div>
                    <div><span className="text-muted">Limit:</span> {a.dailyLimit} a day</div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[15px] text-muted"><span>Today</span><span>{a.appliedToday} of {a.dailyLimit} applied</span></div>
                    <div className="mt-1.5 h-2 rounded bg-line">
                      <div className="h-2 rounded bg-lime" style={{ width: `${Math.min(100, (a.appliedToday / a.dailyLimit) * 100)}%` }} />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <button disabled={pending} onClick={() => run(() => setAgentStatus(a.id, a.status === "running" ? "paused" : "running"))}
                      className={`min-h-[46px] flex-1 rounded-full font-bold text-ground disabled:opacity-60 ${l.btn}`}>{l.btnLabel}</button>
                    <button disabled={pending || a.status === "stopped"} onClick={() => run(() => setAgentStatus(a.id, "stopped"))}
                      className="min-h-[46px] flex-1 rounded-full border border-[#727272] font-semibold disabled:opacity-50">Stop agent</button>
                  </div>
                </div>
              );
            })}
            <NewAgentForm />
          </div>
        </section>

        <div className="flex flex-wrap items-start gap-7">
          <section className="flex min-w-0 flex-[999_1_560px] flex-col gap-3.5">
            <h2 className="font-display text-[32px] font-extrabold">Waiting for your OK</h2>
            {queue.length === 0 && (
              <div className="rounded-xl bg-card p-5 text-muted">All caught up. Your agents will bring new matches tomorrow morning.</div>
            )}
            {queue.map((q) => (
              <div key={q.id} className="flex flex-wrap items-center gap-4 rounded-xl bg-card px-5 py-4">
                <div className="min-w-0 flex-[1_1_260px]">
                  <div className="font-bold">{q.title}</div>
                  <div className="text-base text-muted">{q.company} · by {agentName(q.agentId)} agent · fit {q.fit}</div>
                </div>
                <button disabled={pending} onClick={() => run(() => decideApplication(q.id, "apply"))}
                  className="min-h-11 rounded-full bg-lime px-5 font-bold text-ground disabled:opacity-60">Apply</button>
                <button disabled={pending} onClick={() => run(() => decideApplication(q.id, "skip"))}
                  className="min-h-11 rounded-full border border-[#727272] px-4 font-semibold disabled:opacity-60">Skip</button>
              </div>
            ))}
          </section>

          <aside className="flex max-w-[420px] flex-[1_1_320px] flex-col gap-3 rounded-2xl bg-card p-6">
            <h2 className="font-display text-[26px] font-extrabold">Rules every agent follows</h2>
            <ul className="flex flex-col gap-2.5 text-base">
              <li>✓ Applies only on official career sites and portals that allow it.</li>
              <li>✓ Never applies to the same job twice (enforced by the database).</li>
              <li>✓ Never invents skills on your CV.</li>
              <li>✓ Skips roles below your salary floor.</li>
              <li>✓ Tries a referral or recruiter route first when one exists.</li>
              <li>✓ Stop means stop: nothing is sent after you press it.</li>
            </ul>
          </aside>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl bg-card p-5">
      <div className="text-base text-muted">{label}</div>
      <div className={`font-display text-[40px] font-extrabold ${tone}`}>{value}</div>
    </div>
  );
}
