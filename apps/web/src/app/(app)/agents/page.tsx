import { requireUser } from "@/lib/server/auth";
import { getAgentsDashboard } from "@/lib/server/queries";
import { AgentsBoard } from "./AgentsBoard";

export const metadata = { title: "Apply agents | ReferOrg" };
export const dynamic = "force-dynamic";

export default async function AgentsPage() {
  const user = await requireUser("/agents");
  const data = await getAgentsDashboard(user.id);
  return <AgentsBoard {...data} />;
}
