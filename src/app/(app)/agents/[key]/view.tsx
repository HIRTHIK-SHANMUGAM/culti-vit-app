"use client";
import Link from "next/link";
import { ArrowLeft, Check, ClipboardCheck, ShieldCheck } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader } from "@/components/ui";
import { PageHeader, StatusBadge, Timeline } from "@/components/data";
import { AgentAvatar, SimAiBanner } from "@/components/ai";
import { DispatchDemo, ExceptionDemo, MaintenanceDemo, ProcurementDemo, QADemo, VoiceDemo } from "@/components/ai/demos";
import { AGENT_META } from "@/lib/agents";
import { APPROVAL_LABEL, type ApprovalAction } from "@/lib/approval-labels";
import { fmt } from "@/lib/utils";
import type { agentDetail } from "@/server/queries/agents";

type Detail = ReturnType<typeof agentDetail>;

const LAND_PROMPTS = ["Find survey number 124/2A in Pudhupalayam", "Which farmers have land discrepancies?", "What is the land verification status?", "Summarise registered land"];
const ECON_PROMPTS = ["Which product has the best margin?", "What is the cost per kg of each product?", "Which batches have incomplete costs?", "What drives production cost the most?"];

export function AgentDetail({ agentKey, detail, canRun, materials, tomorrow }: { agentKey: string; detail: Detail; canRun: boolean; materials: { value: string; label: string }[]; tomorrow: string }) {
  const a = AGENT_META[agentKey];
  const demo = (() => {
    if (!canRun) return <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-[13px] text-ink-3">Your role can view this agent but cannot run it.</p>;
    switch (agentKey) {
      case "voice": return <VoiceDemo />;
      case "land": return <QADemo kind="land" prompts={LAND_PROMPTS} placeholder="Ask about survey numbers, farmer land or discrepancies…" />;
      case "economics": return <QADemo kind="economics" prompts={ECON_PROMPTS} placeholder="Ask about product margins or cost per kg…" />;
      case "procurement": return <ProcurementDemo materials={materials} defaultDate={tomorrow} />;
      case "dispatch": return <DispatchDemo defaultDate={tomorrow} />;
      case "maintenance": return <MaintenanceDemo />;
      case "exceptions": return <ExceptionDemo />;
      case "chief": return <div className="flex flex-col items-start gap-3"><p className="text-[13px] text-ink-2">The Chief Operations Agent answers in a chat of its own, drawing on live data and your role’s permissions.</p><Button asChild><Link href="/agents/ask">Open Ask FibreFlow</Link></Button></div>;
      default: return <p className="text-[13px] text-ink-3">This agent works in the background — it is triggered by the other agents’ workflows (for example, the voice call creates a pending account for the Account agent). There is no standalone demo; see its activity below.</p>;
    }
  })();
  return (
    <>
      <div className="mb-3"><Link href="/agents" className="inline-flex items-center gap-1 text-[12.5px] text-ink-3 hover:text-ink"><ArrowLeft className="size-3.5" /> AI Agent Center</Link></div>
      <PageHeader title={<span className="flex items-center gap-3"><AgentAvatar agent={agentKey} size={40} />{a.name}</span>} description={a.role} />
      <div className="mb-5"><SimAiBanner /></div>
      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card><CardHeader title={a.demo?.label ?? "Demo"} description="Runs against the live demo database" /><CardBody>{demo}</CardBody></Card>
          <Card><CardHeader title="Activity log" description={`${detail.acts.length} most recent`} />
            <CardBody>{detail.acts.length ? (
              <div className="scrollbar-thin overflow-x-auto"><table className="w-full text-[12.5px]"><thead><tr className="text-left text-[11px] uppercase tracking-wide text-ink-3"><th className="pb-2">When</th><th>Task</th><th>Result</th><th>Status</th></tr></thead>
                <tbody>{detail.acts.slice(0, 12).map((x) => <tr key={x.id} className="border-t border-line/70 align-top"><td className="whitespace-nowrap py-2 pr-3 text-ink-3">{fmt.dateTime(x.startedAt)}</td><td className="pr-3 font-medium">{x.task}</td><td className="pr-3 text-ink-2">{x.result ?? "—"}</td><td><StatusBadge status={x.status} /></td></tr>)}</tbody></table></div>
            ) : <p className="text-[12.5px] text-ink-3">No activity recorded yet.</p>}</CardBody></Card>
        </div>
        <div className="space-y-5">
          <Card><CardHeader title="What it does" description={a.description} icon={<ShieldCheck />} />
            <CardBody className="space-y-3">
              <div><div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-3">Can do on its own</div><ul className="space-y-1">{a.can.map((c) => <li key={c} className="flex gap-2 text-[12.5px]"><Check className="mt-0.5 size-3.5 shrink-0 text-ok" />{c}</li>)}</ul></div>
              <div><div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-3">Needs your approval</div><ul className="space-y-1">{a.needsApproval.map((c) => <li key={c} className="flex gap-2 text-[12.5px]"><ClipboardCheck className="mt-0.5 size-3.5 shrink-0 text-warn" />{c}</li>)}</ul></div>
            </CardBody></Card>
          <Card><CardHeader title="Approval requests" />
            <CardBody className="space-y-2">
              {detail.approvals.length === 0 && <p className="text-[12.5px] text-ink-3">No requests from this agent.</p>}
              {detail.approvals.slice(0, 6).map((p) => (
                <Link key={p.id} href={`/approvals?id=${p.id}`} className="block rounded-lg border border-line px-3 py-2 transition hover:bg-surface-2">
                  <div className="line-clamp-2 text-[12.5px] font-medium">{p.title}</div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-ink-3"><span>{APPROVAL_LABEL[p.actionType as ApprovalAction] ?? p.actionType}</span><Badge tone={p.status === "approved" ? "ok" : p.status === "pending" ? "warn" : "neutral"}>{fmt.label(p.status)}</Badge></div>
                </Link>
              ))}
            </CardBody></Card>
          {detail.acts.length > 0 && <Card><CardHeader title="Timeline" /><CardBody><Timeline items={detail.acts.slice(0, 6).map((x) => ({ id: x.id, title: <span className="text-[12.5px]">{x.task}</span>, meta: fmt.dateTime(x.startedAt) }))} /></CardBody></Card>}
        </div>
      </div>
    </>
  );
}
