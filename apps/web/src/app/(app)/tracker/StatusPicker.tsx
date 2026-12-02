"use client";
import { useTransition } from "react";
import { TRACKED_STATUSES, type TrackedStatus } from "@referorg/db/statuses";
import { setApplicationStatus } from "./actions";

const label: Record<TrackedStatus, string> = {
  applied: "Applied", acknowledged: "Acknowledged", interview: "Interview", offer: "Offer", hired: "Hired", rejected: "Rejected", closed: "Closed",
};

export function StatusPicker({ id, status }: { id: string; status: TrackedStatus }) {
  const [pending, start] = useTransition();
  return (
    <label className="flex items-center gap-2 text-base">
      <span className="sr-only">Update status</span>
      <select disabled={pending} defaultValue={status}
        onChange={(e) => start(async () => { await setApplicationStatus(id, e.target.value as TrackedStatus); })}
        className="h-11 rounded-full bg-card-2 px-4 font-semibold outline-none ring-lime focus:ring-2 disabled:opacity-60">
        {TRACKED_STATUSES.map((s) => <option key={s} value={s}>{label[s]}</option>)}
      </select>
    </label>
  );
}
