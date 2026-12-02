import Link from "next/link";
import { requireUser } from "@/lib/server/auth";
import { getMyApplications } from "@/lib/server/queries2";
import { Card, PageHeader, statusLabel } from "@/components/PageHeader";
import type { TrackedStatus } from "@referorg/db/statuses";
import { StatusPicker } from "./StatusPicker";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tracker | ReferOrg" };

const columns: { title: string; statuses: string[]; tone: string }[] = [
  { title: "Applied", statuses: ["applied", "acknowledged"], tone: "text-lime" },
  { title: "Interviewing", statuses: ["interview"], tone: "text-gold" },
  { title: "Offer", statuses: ["offer", "hired"], tone: "text-gold" },
  { title: "Closed", statuses: ["rejected", "closed"], tone: "text-muted" },
];

export default async function TrackerPage() {
  const user = await requireUser("/tracker");
  const apps = await getMyApplications(user.id);

  return (
    <>
      <PageHeader eyebrow="Tracker" title="Every application, one board.">
        Update a stage when you hear back. Got rejected? Decode why and fix it for the next one.
      </PageHeader>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] items-start gap-5 px-8 pb-14 pt-2">
        {columns.map((col) => {
          const items = apps.filter((a) => col.statuses.includes(a.status));
          return (
            <section key={col.title} className="flex flex-col gap-3">
              <h2 className={`font-display text-2xl font-extrabold ${col.tone}`}>{col.title} <span className="text-muted">{items.length}</span></h2>
              {items.length === 0 && <Card className="text-base text-muted">Nothing here yet.</Card>}
              {items.map((a) => (
                <Card key={a.id} className="flex flex-col gap-3">
                  <div>
                    <div className="font-bold">{a.title}</div>
                    <div className="text-base text-muted">{a.company} · via {a.route}{a.source === "confirmed" ? " · confirmed" : ""}</div>
                    <div className="text-[15px] text-muted">{statusLabel[a.status]} · updated {a.updatedAt.toLocaleDateString("en-IN")}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPicker id={a.id} status={a.status as TrackedStatus} />
                    {a.status === "rejected" ? (
                      <Link href={`/decoder?app=${a.id}`} className="text-base font-semibold text-lime">Decode why →</Link>
                    ) : null}
                  </div>
                </Card>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}
