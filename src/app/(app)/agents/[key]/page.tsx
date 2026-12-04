import { notFound } from "next/navigation";
import { requirePage } from "@/server/auth";
import { agentDetail } from "@/server/queries/agents";
import { lookups } from "@/server/queries/lookups";
import { AGENT_META } from "@/lib/agents";
import { can } from "@/lib/rbac";
import { todayISO } from "@/lib/utils";
import { tomorrow } from "@/server/agents/dispatch";
import { AgentDetail } from "./view";

export async function generateMetadata({ params }: PageProps<"/agents/[key]">) {
  const { key } = await params;
  return { title: `${AGENT_META[key]?.name ?? "Agent"} · FibreFlow` };
}

export default async function AgentPage({ params }: PageProps<"/agents/[key]">) {
  const user = await requirePage("ai:view");
  const { key } = await params;
  if (!AGENT_META[key]) notFound();
  const today = todayISO();
  return (
    <AgentDetail
      agentKey={key}
      detail={agentDetail(key)}
      canRun={can(user.role, "ai:run")}
      materials={lookups().materials}
      tomorrow={tomorrow(today)}
    />
  );
}
