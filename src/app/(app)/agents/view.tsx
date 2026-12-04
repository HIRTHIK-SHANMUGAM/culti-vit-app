"use client";
import * as React from "react";
import Link from "next/link";
import { ArrowRight, Bot, ClipboardCheck, MessageSquare, ShieldAlert, Zap } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Segmented } from "@/components/ui";
import { Kpi, PageHeader, StatusBadge, Timeline } from "@/components/data";
import { AgentAvatar, SimAiBanner } from "@/components/ai";
import { AGENTS, AGENT_META } from "@/lib/agents";
import { fmt, cn } from "@/lib/utils";
import { APPROVAL_LABEL, type ApprovalAction } from "@/lib/approval-labels";
import type { agentOverview } from "@/server/queries/agents";
import type * as S from "@/db/schema";

type Data = ReturnType<typeof agentOverview>;
const DOT = { idle: "bg-ink-3/50", working: "bg-info animate-pulse", waiting_approval: "bg-warn", needs_attention: "bg-bad" } as const;

export function AgentCenter({ data, canRun }: { data: Data; canRun: boolean }) {
  const [filter, setFilter] = React.useState<"all" | "demo" | "attention">("all");
  const stat = new Map(data.agents.map((a) => [a.key, a]));
  const shown = AGENTS.filter((a) => (filter === "demo" ? !!a.demo : filter === "attention" ? stat.get(a.key)?.status !== "idle" : true));
  const todayTasks = data.agents.reduce((a, x) => a + x.today, 0);
  const waiting = data.agents.reduce((a, x) => a + x.waiting, 0);
  return (
    <>
      <PageHeader title="AI Agent Center" description="Twelve simulated agents that watch, answer and propose. They never act on their own authority: consequential steps wait for your approval."
        actions={<Button asChild><Link href="/agents/ask"><MessageSquare /> Ask FibreFlow</Link></Button>} />
      <div className="mb-5"><SimAiBanner /></div>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Agents" value={AGENTS.length} icon={<Bot />} hint="All simulated" />
        <Kpi label="Tasks today" value={todayTasks} icon={<Zap />} />
        <Kpi label="Awaiting your approval" value={data.pending.length} icon={<ClipboardCheck />} tone={data.pending.length ? "warn" : undefined} href="/approvals" hint={`${waiting} agent task(s) blocked on you`} />
        <Kpi label="Need attention" value={data.agents.filter((a) => a.status === "needs_attention").length} icon={<ShieldAlert />} tone={data.agents.some((a) => a.status === "needs_attention") ? "bad" : undefined} />
      </div>
      <div className="grid gap-5 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-[14px] font-semibold">Agent roster</h2><Segmented size="sm" value={filter} onChange={setFilter} options={[{ value: "all", label: "All" }, { value: "demo", label: "With demos" }, { value: "attention", label: "Active" }]} /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            {shown.map((a) => {
              const st = stat.get(a.key)!;
              return (
                <Link key={a.key} href={`/agents/${a.key}`} className="group rounded-2xl border border-line bg-surface p-4 transition hover:border-line-strong hover:shadow-md focus-visible:outline-2 focus-visible:outline-emerald">
                  <div className="flex items-start gap-3">
                    <AgentAvatar agent={a.key} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2"><span className="truncate text-[13.5px] font-semibold">{a.name}</span><span className="flex shrink-0 items-center gap-1.5 text-[11px] text-ink-3"><span className={cn("size-2 rounded-full", DOT[st.status])} />{fmt.label(st.status)}</span></div>
                      <p className="mt-0.5 line-clamp-2 text-[12px] text-ink-3">{a.role}</p>
                    </div>
                  </div>
                  <div className="mt-3 rounded-lg bg-surface-2/70 px-2.5 py-2 text-[11.5px] text-ink-2">{st.last ? <><span className="font-medium">{st.last.task}</span>{st.last.result && <span className="line-clamp-1 text-ink-3">{st.last.result}</span>}</> : <span className="text-ink-3">No activity yet</span>}</div>
                  <div className="mt-3 flex items-center justify-between text-[11.5px] text-ink-3"><span>{st.total} tasks{st.waiting > 0 && <Badge tone="warn" className="ml-2">{st.waiting} awaiting approval</Badge>}</span><span className="flex items-center gap-1 font-medium text-emerald-strong opacity-0 transition group-hover:opacity-100">{a.demo ? "Open demo" : "Details"} <ArrowRight className="size-3.5" /></span></div>
                </Link>
              );
            })}
          </div>
        </div>
        <div className="space-y-5">
          <Card><CardHeader title="AI approval queue" description="Proposals waiting for a decision" icon={<ClipboardCheck />} action={<Link href="/approvals" className="text-[12px] font-medium text-emerald-strong hover:underline">Open</Link>} />
            <CardBody className="space-y-2">
              {data.pending.length === 0 && <p className="text-[12.5px] text-ink-3">Nothing waiting. Run a demo to generate proposals.</p>}
              {data.pending.slice(0, 6).map((p) => (
                <Link key={p.id} href={`/approvals?id=${p.id}`} className="block rounded-lg border border-line px-3 py-2 transition hover:bg-surface-2">
                  <div className="line-clamp-2 text-[12.5px] font-medium">{p.title}</div>
                  <div className="mt-0.5 flex items-center justify-between text-[11px] text-ink-3"><span>{AGENT_META[p.agentKey ?? ""]?.name ?? "Agent"} · {APPROVAL_LABEL[p.actionType as ApprovalAction] ?? p.actionType}</span><span>{fmt.dateTime(p.at)}</span></div>
                </Link>
              ))}
            </CardBody></Card>
          <Card><CardHeader title="Recent agent activity" />
            <CardBody>{data.recent.length ? <Timeline items={data.recent.slice(0, 8).map((a: typeof S.agentActivities.$inferSelect) => ({ id: a.id, title: <span className="text-[12.5px]"><b>{AGENT_META[a.agentKey]?.name ?? a.agentKey}</b> · {a.task}</span>, meta: <span className="flex items-center gap-2">{fmt.dateTime(a.startedAt)} <StatusBadge status={a.status} /></span> }))} /> : <p className="text-[12.5px] text-ink-3">No activity yet.</p>}</CardBody></Card>
          {!canRun && <p className="text-[12px] text-ink-3">Your role can view agents and ask questions but cannot run agent actions.</p>}
        </div>
      </div>
    </>
  );
}
