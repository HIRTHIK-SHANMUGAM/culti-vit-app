import "server-only";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { AGENTS } from "@/lib/agents";
import { todayISO } from "@/lib/utils";

export type AgentStatus = "idle" | "working" | "waiting_approval" | "needs_attention";

export function agentOverview() {
  const db = getDb();
  const acts = db.select().from(s.agentActivities).orderBy(desc(s.agentActivities.startedAt)).all();
  const today = todayISO();
  const agents = AGENTS.map((a) => {
    const mine = acts.filter((x) => x.agentKey === a.key);
    const status: AgentStatus = mine.some((x) => x.status === "working") ? "working" : mine.some((x) => x.status === "waiting_approval") ? "waiting_approval" : mine.slice(0, 5).some((x) => x.status === "needs_attention" || x.status === "failed") ? "needs_attention" : "idle";
    return { key: a.key, status, total: mine.length, today: mine.filter((x) => x.startedAt.slice(0, 10) === today).length, waiting: mine.filter((x) => x.status === "waiting_approval").length, last: mine[0] ? { task: mine[0].task, result: mine[0].result, at: mine[0].startedAt, status: mine[0].status } : null };
  });
  const pending = db.select().from(s.approvals).where(eq(s.approvals.status, "pending")).all().filter((a) => a.requestedByType === "agent").map((a) => ({ id: a.id, title: a.title, agentKey: a.agentKey, at: a.createdAt, actionType: a.actionType }));
  return { agents, recent: acts.slice(0, 14), pending };
}

export function agentDetail(key: string) {
  const db = getDb();
  const acts = db.select().from(s.agentActivities).where(eq(s.agentActivities.agentKey, key)).orderBy(desc(s.agentActivities.startedAt)).limit(60).all();
  const approvals = db.select().from(s.approvals).where(eq(s.approvals.agentKey, key)).orderBy(desc(s.approvals.createdAt)).limit(20).all();
  return { acts, approvals };
}
