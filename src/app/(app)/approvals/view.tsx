"use client";
import * as React from "react";
import Link from "next/link";
import { Bell, Bot, Check, MessageSquareWarning, X } from "lucide-react";
import { Badge, Button, Card, CardBody, DemoTag, Drawer, Field, Segmented, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from "@/components/ui";
import { EmptyState, KV, PageHeader, StatusBadge } from "@/components/data";
import { useAction } from "@/components/forms";
import { useTabParam } from "@/components/data/range-filter";
import { AGENT_META } from "@/lib/agents";
import { fmt, cn } from "@/lib/utils";
import { decideApprovalAction } from "@/server/actions/ops";
import { markNotificationsRead } from "@/server/actions/system";
import { APPROVAL_LABEL, type ApprovalAction } from "@/lib/approval-labels";
import type * as S from "@/db/schema";

type A = typeof S.approvals.$inferSelect & { canDecide: boolean };

export function ApprovalsView({ approvals, notifications, focus }: { approvals: A[]; notifications: (typeof S.notifications.$inferSelect)[]; focus?: string }) {
  const [tab, setTab] = useTabParam(focus ? "pending" : "pending");
  const [sel, setSel] = React.useState<A | null>(approvals.find((a) => a.id === focus) ?? null);
  const [notes, setNotes] = React.useState("");
  const decide = useAction(decideApprovalAction, { onSuccess: () => setSel(null) });
  const [source, setSource] = React.useState<"all" | "agent" | "human">(approvals.find((a) => a.id === focus)?.requestedByType === "agent" ? "agent" : "all");
  const visible = approvals.filter((a) => source === "all" || (source === "agent") === (a.requestedByType === "agent"));
  const pending = visible.filter((a) => a.status === "pending");
  const decided = visible.filter((a) => a.status !== "pending");
  const aiPending = approvals.filter((a) => a.status === "pending" && a.requestedByType === "agent").length;
  const unread = notifications.filter((n) => !n.read).length;
  const go = (a: A, decision: "approved" | "rejected" | "changes_requested") => decide.run({ id: a.id, decision, notes });
  const row = (a: A) => (
    <button key={a.id} onClick={() => { setSel(a); setNotes(""); }} className="flex w-full items-start justify-between gap-4 rounded-xl border border-line bg-surface px-4 py-3 text-left transition hover:border-line-strong hover:shadow-sm">
      <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="font-medium">{a.title}</span>{a.requestedByType === "agent" && <Badge tone="brand"><Bot className="size-3" /> {AGENT_META[a.agentKey as keyof typeof AGENT_META]?.name ?? "AI agent"}</Badge>}</div>
        <div className="mt-0.5 text-[12px] text-ink-3">{APPROVAL_LABEL[a.actionType as ApprovalAction] ?? fmt.label(a.actionType)} · requested by {a.requestedBy} · {fmt.dateTime(a.createdAt)}</div></div>
      <StatusBadge status={a.status} />
    </button>
  );
  return (
    <>
      <PageHeader title="Notifications & Approvals" description="Everything that needs an administrator's decision — including every action proposed by an AI agent. Nothing an agent proposes is applied until approved here." />
      <div className="mb-4 flex flex-wrap items-center gap-3"><Segmented size="sm" value={source} onChange={setSource} options={[{ value: "all", label: "All requests" }, { value: "agent", label: <span className="flex items-center gap-1"><Bot className="size-3.5" /> AI agents{aiPending > 0 && ` (${aiPending})`}</span> }, { value: "human", label: "Staff" }]} />{source === "agent" && <span className="text-[12px] text-ink-3">AI Approval Center — approve, reject or request changes. Agents cannot apply anything themselves.</span>}</div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList><TabsTrigger value="pending" count={pending.length}>Pending approvals</TabsTrigger><TabsTrigger value="history" count={decided.length}>Decided</TabsTrigger><TabsTrigger value="notifications" count={unread || undefined}>Notifications</TabsTrigger></TabsList>
        <TabsContent value="pending"><div className="space-y-2">{pending.length ? pending.map(row) : <EmptyState title="Nothing waiting" description="All approval requests have been decided." />}</div></TabsContent>
        <TabsContent value="history"><div className="space-y-2">{decided.length ? decided.map(row) : <EmptyState title="No decisions yet" />}</div></TabsContent>
        <TabsContent value="notifications">
          <div className="mb-3 flex justify-end"><Button variant="secondary" size="sm" disabled={!unread} onClick={() => markNotificationsRead()}><Check /> Mark all read</Button></div>
          <div className="space-y-2">
            {notifications.length === 0 && <EmptyState title="No notifications" />}
            {notifications.map((n) => { const body = (<div className={cn("flex items-start gap-3 rounded-xl border bg-surface px-4 py-3", n.read ? "border-line" : "border-emerald/40")}><Bell className={cn("mt-0.5 size-4", n.severity === "critical" ? "text-bad" : n.severity === "warning" ? "text-warn" : "text-ink-3")} /><div className="min-w-0 flex-1"><div className="flex items-center gap-2 text-[13px] font-medium">{n.title}{!n.read && <span className="size-1.5 rounded-full bg-emerald" aria-label="Unread" />}</div>{n.body && <div className="text-[12px] text-ink-3">{n.body}</div>}<div className="mt-0.5 text-[11px] text-ink-3">{fmt.dateTime(n.createdAt)}</div></div></div>); return n.link ? <Link key={n.id} href={n.link} className="block hover:opacity-90">{body}</Link> : <div key={n.id}>{body}</div>; })}
          </div>
        </TabsContent>
      </Tabs>
      <Drawer open={!!sel} onOpenChange={(o) => !o && setSel(null)} title={sel?.title ?? ""} description={sel ? `${APPROVAL_LABEL[sel.actionType as ApprovalAction] ?? sel.actionType} · ${sel.id}` : undefined}
        footer={sel && sel.status === "pending" && (sel.canDecide ? <div className="flex w-full flex-wrap justify-end gap-2"><Button variant="outlineDanger" loading={decide.pending} onClick={() => go(sel, "rejected")}><X /> Reject</Button><Button variant="secondary" loading={decide.pending} onClick={() => go(sel, "changes_requested")}><MessageSquareWarning /> Request changes</Button><Button loading={decide.pending} onClick={() => go(sel, "approved")}><Check /> Approve</Button></div> : <p className="text-[12.5px] text-ink-3">Your role cannot decide this type of approval.</p>)}>
        {sel && (
          <div className="space-y-5">
            {sel.requestedByType === "agent" && <div className="flex items-center gap-2 rounded-lg border border-info/30 bg-info-bg px-3 py-2 text-[12px] text-info"><Bot className="size-4" /> Proposed by {AGENT_META[sel.agentKey as keyof typeof AGENT_META]?.name ?? "an AI agent"} <DemoTag kind="SIMULATED" /> — the agent cannot apply this itself.</div>}
            <KV cols={2} items={[{ label: "Status", value: <StatusBadge status={sel.status} /> }, { label: "Requested by", value: sel.requestedBy }, { label: "Requested", value: fmt.dateTime(sel.createdAt) }, { label: "Related", value: sel.relatedId ?? "—" }]} />
            {sel.supporting && sel.supporting.length > 0 && <div><div className="mb-2 text-[12px] font-semibold text-ink-2">Supporting information</div><KV cols={1} items={sel.supporting.map((s) => ({ label: s.label, value: s.value }))} /></div>}
            <div><div className="mb-2 text-[12px] font-semibold text-ink-2">What will happen on approval</div><pre className="scrollbar-thin max-h-60 overflow-auto rounded-lg bg-surface-2 p-3 text-[11.5px] leading-relaxed">{JSON.stringify(sel.payload, null, 2)}</pre></div>
            {sel.status !== "pending" && <div className="rounded-lg bg-surface-2 p-3 text-[12.5px]"><b>Decision:</b> {fmt.label(sel.status)} by {sel.decidedBy} on {fmt.dateTime(sel.decidedAt)}{sel.notes && <div className="mt-1 text-ink-2">“{sel.notes}”</div>}{sel.resultRef && <div className="mt-1">Result: <span className="font-mono">{sel.resultRef}</span></div>}</div>}
            {sel.status === "pending" && sel.canDecide && <Field label="Decision notes" hint="Recorded in the audit log. Recommended when rejecting or requesting changes."><Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>}
            {decide.error && <p role="alert" className="text-[12.5px] text-bad">{decide.error}</p>}
            <Card><CardBody className="text-[12px] text-ink-3">Related record: {sel.relatedType && sel.relatedId ? <span className="font-mono">{sel.relatedType} {sel.relatedId}</span> : "none yet — created on approval"}</CardBody></Card>
          </div>
        )}
      </Drawer>
    </>
  );
}
