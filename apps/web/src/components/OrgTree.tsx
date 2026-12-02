import type { TreeNode } from "@/lib/types";

function Node({ n }: { n: TreeNode }) {
  const style =
    n.highlight === "role-recruiter" ? "bg-lime text-ground"
    : n.highlight === "hiring-manager" ? "bg-card-2 border border-sky"
    : "bg-card-2";
  return (
    <div className={`min-w-[180px] rounded-md px-4 py-2.5 text-center ${style}`}>
      <div className="font-semibold">{n.name}</div>
      <div className={`text-[15px] ${n.highlight === "role-recruiter" ? "" : "text-muted"}`}>{n.title}</div>
    </div>
  );
}

/** Renders a branch: node, a connector, then its children. Dashed = inferred. */
function Branch({ n }: { n: TreeNode }) {
  const kids = n.children ?? [];
  const dashed = kids.some((k) => k.inferred);
  return (
    <div className="flex flex-col items-center">
      <Node n={n} />
      {kids.length > 0 && (
        <>
          <div className={`h-6 ${dashed ? "border-l-2 border-dashed border-[#727272]" : "w-0.5 bg-[#727272]"}`} />
          <div className="flex gap-3">{kids.map((k) => <Branch key={k.name} n={k} />)}</div>
        </>
      )}
    </div>
  );
}

export function OrgTree({ groups }: { groups: { label: string; root: TreeNode }[] }) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <h2 className="font-display text-[32px] font-extrabold">Team tree</h2>
        <span className="text-base text-muted">Solid line = confirmed reporting · dashed = inferred</span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-7 rounded-lg bg-card px-5 py-7">
        {groups.map((g) => (
          <div key={g.label} className="flex flex-col items-center">
            <div className="mb-3 text-[15px] font-bold text-muted">{g.label}</div>
            <Branch n={g.root} />
          </div>
        ))}
      </div>
    </section>
  );
}
