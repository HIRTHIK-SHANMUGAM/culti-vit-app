"use client";
import * as React from "react";
import Link from "next/link";
import { Bot, ExternalLink, MessageSquare, ShieldCheck } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, DemoTag, Dialog, Field, Input, NativeSelect, Switch, Textarea } from "@/components/ui";
import { KV, PageHeader, StatusBadge, Stepper, Timeline } from "@/components/data";
import { ActionButton, useAction } from "@/components/forms";
import { EXCEPTION_STAGES } from "@/lib/flows";
import { fmt } from "@/lib/utils";
import { commentExceptionAction, promoteDraftExceptionAction, updateExceptionAction } from "@/server/actions/ops";
import { SeverityBadge } from "../view";
import type * as S from "@/db/schema";

const NEXT: Record<string, string[]> = { open: ["acknowledged", "in_progress"], acknowledged: ["in_progress", "waiting"], in_progress: ["waiting", "resolved"], waiting: ["in_progress", "resolved"], resolved: ["closed", "in_progress"], closed: [] };

export function ExceptionDetail({ exception: e, comments, users, link, canWrite, canClose }: { exception: typeof S.exceptions.$inferSelect; comments: (typeof S.exceptionComments.$inferSelect)[]; users: { value: string; label: string }[]; link: string | null; canWrite: boolean; canClose: boolean }) {
  const [target, setTarget] = React.useState<string | null>(null);
  const [notes, setNotes] = React.useState(e.resolutionNotes ?? "");
  const [confirmed, setConfirmed] = React.useState(false);
  const [comment, setComment] = React.useState("");
  const upd = useAction(updateExceptionAction, { onSuccess: () => setTarget(null) });
  const add = useAction(commentExceptionAction, { onSuccess: () => setComment("") });
  const serious = ["finance", "farmer_land"].includes(e.category) || ["high", "critical"].includes(e.severity);
  const closing = target === "resolved" || target === "closed";
  const draft = e.status === "draft";
  return (
    <>
      <PageHeader eyebrow={<Link href="/exceptions">Exception Center</Link>} title={e.title} tags={<><StatusBadge status={e.status} /><SeverityBadge severity={e.severity} />{e.source === "agent" && <><Badge tone="brand"><Bot className="size-3" /> AI agent</Badge><DemoTag kind="SIMULATED" /></>}</>} description={`${e.id} · ${fmt.label(e.category)} · opened ${fmt.dateTime(e.createdAt)}`}
        actions={canWrite && !draft && <div className="flex flex-wrap gap-2">{(NEXT[e.status] ?? []).filter((n) => n !== "closed" || canClose).map((n) => <Button key={n} variant={n === "resolved" || n === "closed" ? "primary" : "secondary"} onClick={() => { setTarget(n); setConfirmed(false); }}>{n === "closed" ? "Close" : `Mark ${fmt.label(n)}`}</Button>)}</div>} />
      {draft && <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-info/30 bg-info-bg px-4 py-3 text-[12.5px] text-info"><span><b>Draft created by an AI agent.</b> It is not an official exception until an administrator confirms it.</span>{canWrite && <span className="flex gap-2"><ActionButton action={promoteDraftExceptionAction} input={{ id: e.id }} variant="primary">Confirm as exception</ActionButton><ActionButton action={promoteDraftExceptionAction} input={{ id: e.id, discard: true }} variant="ghost">Discard</ActionButton></span>}</div>}
      {!draft && <div className="mb-5 rounded-xl border border-line bg-surface p-4"><Stepper stages={EXCEPTION_STAGES} current={e.status} labels={{ in_progress: "In progress" }} /></div>}
      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card><CardHeader title="Description" /><CardBody className="space-y-4"><p className="text-[13.5px] leading-relaxed">{e.description}</p>
            {e.evidence && Object.keys(e.evidence).length > 0 && <div><div className="mb-1.5 text-[12px] font-medium text-ink-2">Evidence</div><div className="flex flex-wrap gap-1.5">{Object.entries(e.evidence).map(([k, v]) => <span key={k} className="rounded-md bg-surface-2 px-2 py-1 text-[11.5px] text-ink-2">{fmt.label(k)}: <b>{String(v)}</b></span>)}</div></div>}
            {e.resolutionNotes && <div className="rounded-lg bg-ok-bg px-3 py-2 text-[12.5px] text-ok"><b>Resolution:</b> {e.resolutionNotes}</div>}
          </CardBody></Card>
          <Card><CardHeader title="Discussion & history" icon={<MessageSquare />} /><CardBody className="space-y-4">
            <Timeline items={comments.map((c) => ({ id: c.id, title: c.kind === "comment" ? c.author : <span className="text-ink-2">{c.body}</span>, meta: `${c.kind === "comment" ? "Comment" : fmt.label(c.kind)} · ${c.kind === "comment" ? "" : `${c.author} · `}${fmt.dateTime(c.at)}`, body: c.kind === "comment" ? <p className="text-[13px]">{c.body}</p> : undefined }))} />
            {comments.length === 0 && <p className="text-[12.5px] text-ink-3">No activity yet.</p>}
            {canWrite && <div className="flex gap-2"><Textarea rows={2} placeholder="Add a comment…" value={comment} onChange={(ev) => setComment(ev.target.value)} aria-label="Comment" /><Button loading={add.pending} disabled={!comment.trim()} onClick={() => add.run({ id: e.id, body: comment })}>Post</Button></div>}
          </CardBody></Card>
        </div>
        <div className="space-y-5">
          <Card><CardHeader title="Details" /><CardBody><KV cols={1} items={[{ label: "Category", value: fmt.label(e.category) }, { label: "Severity", value: <SeverityBadge severity={e.severity} /> }, { label: "Source", value: e.source === "agent" ? "AI agent (simulated)" : e.source === "system" ? "Rule engine" : "Administrator" }, { label: "Due", value: fmt.date(e.dueDate) }, { label: "Rule", value: e.ruleKey ?? "—" }]} />
            <div className="mt-4"><Field label="Assigned to"><NativeSelect value={e.assignedTo ?? ""} disabled={!canWrite} onChange={(ev) => upd.run({ id: e.id, assignedTo: ev.target.value || null })}><option value="">Unassigned</option>{users.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}</NativeSelect></Field></div>
            {canWrite && <div className="mt-3"><Field label="Severity"><NativeSelect value={e.severity} onChange={(ev) => upd.run({ id: e.id, severity: ev.target.value })}>{["low", "medium", "high", "critical"].map((v) => <option key={v} value={v}>{fmt.label(v)}</option>)}</NativeSelect></Field></div>}
            {link && <Link href={link} className="mt-4 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-emerald-strong hover:underline"><ExternalLink className="size-3.5" /> Open related {fmt.label(e.relatedType ?? "record")} {e.relatedId}</Link>}
          </CardBody></Card>
        </div>
      </div>
      <Dialog open={!!target} onOpenChange={(o) => !o && setTarget(null)} title={target === "closed" ? "Close exception" : target === "resolved" ? "Resolve exception" : `Mark ${fmt.label(target ?? "")}`} size="sm"
        footer={<><Button variant="ghost" onClick={() => setTarget(null)}>Cancel</Button><Button loading={upd.pending} disabled={closing && (!notes.trim() || (serious && !confirmed))} onClick={() => target && upd.run({ id: e.id, status: target, resolutionNotes: closing ? notes : undefined, confirmed: closing ? confirmed : undefined })}>Confirm</Button></>}>
        <div className="space-y-3">
          {closing ? <>
            <Field label="Resolution notes" required hint="Required to resolve or close."><Textarea rows={3} value={notes} onChange={(ev) => setNotes(ev.target.value)} autoFocus /></Field>
            {serious && <div className="rounded-lg border border-warn/30 bg-warn-bg p-3 text-[12.5px] text-warn"><div className="mb-2 flex items-center gap-2 font-medium"><ShieldCheck className="size-4" /> Administrator confirmation required</div>This is a {e.severity}-severity {fmt.label(e.category)} exception. Financial, land-related and serious items cannot be closed without explicit confirmation.<div className="mt-3"><Switch checked={confirmed} onCheckedChange={setConfirmed} label="I confirm this exception is genuinely resolved" /></div></div>}
          </> : <p className="text-[13px] text-ink-2">The status change is recorded in the exception history and audit log.</p>}
          {upd.error && <p role="alert" className="text-[12.5px] text-bad">{upd.error}</p>}
        </div>
      </Dialog>
    </>
  );
}
