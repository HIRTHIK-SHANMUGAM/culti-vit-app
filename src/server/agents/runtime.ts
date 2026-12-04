import "server-only";
import * as s from "@/db/schema";
import { AGENT_META, type AgentKey } from "@/lib/agents";
import { nextId, PREFIX, type Ctx } from "../core";

/**
 * Agents are SIMULATED. They never hold their own authority: an agent writes records only through the
 * same domain services an administrator uses, attributed to the agent in the audit log, and anything
 * consequential is routed through the approval queue.
 */
export const agentCtx = (ctx: Ctx, key: AgentKey): Ctx => ({ ...ctx, actor: `${AGENT_META[key].name} (simulated)`, actorType: "agent" });

export interface ActivityInput {
  related?: [type: string, id: string] | null;
  result?: string;
  status?: "working" | "completed" | "waiting_approval" | "needs_attention" | "failed";
  approvalId?: string | null;
}
export function logActivity(ctx: Ctx, key: AgentKey, task: string, o: ActivityInput = {}) {
  const status = o.status ?? "completed";
  const id = nextId(ctx.db, PREFIX.activity, 5);
  ctx.db.insert(s.agentActivities).values({
    id, taskId: nextId(ctx.db, PREFIX.task, 5), agentKey: key, task, relatedType: o.related?.[0] ?? null, relatedId: o.related?.[1] ?? null,
    startedAt: ctx.now, completedAt: status === "completed" || status === "failed" ? ctx.now : null, result: o.result ?? null, status, requiresApproval: !!o.approvalId, approvalId: o.approvalId ?? null,
  }).run();
  return id;
}

/** Structured answer blocks rendered by the chat and agent demo UIs. */
export type Block =
  | { type: "text"; text: string }
  | { type: "metrics"; items: { label: string; value: string; hint?: string; tone?: "ok" | "warn" | "bad" }[] }
  | { type: "table"; columns: string[]; rows: (string | number)[][]; caption?: string }
  | { type: "list"; items: string[] }
  | { type: "bar"; title: string; items: { label: string; value: number; display: string }[] };
export interface Source { label: string; href: string }
export interface Answer {
  agent: AgentKey;
  intent: string;
  title: string;
  blocks: Block[];
  sources: Source[];
  followUps?: string[];
}

export const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
export const inr2 = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const kg = (n: number) => `${Math.round(n).toLocaleString("en-IN")} kg`;
export const tonnes = (n: number) => `${(n / 1000).toLocaleString("en-IN", { maximumFractionDigits: 1 })} t`;
