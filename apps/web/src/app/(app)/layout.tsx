import { Sidebar } from "@/components/Sidebar";
import { getSidebarTargets } from "@/lib/server/queries2";

// Everything inside (app) shares the sidebar. The marketing page "/" does not.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const targets = await getSidebarTargets();
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar targets={targets} />
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
