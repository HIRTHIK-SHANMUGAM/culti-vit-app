import { requirePage } from "@/server/auth";
import { agentOverview } from "@/server/queries/agents";
import { can } from "@/lib/rbac";
import { AgentCenter } from "./view";

export const metadata = { title: "AI Agent Center · FibreFlow" };

export default async function AgentsPage() {
  const user = await requirePage("ai:view");
  return <AgentCenter data={agentOverview()} canRun={can(user.role, "ai:run")} />;
}
