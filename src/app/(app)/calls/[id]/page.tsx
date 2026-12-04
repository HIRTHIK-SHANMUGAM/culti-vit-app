import { notFound } from "next/navigation";
import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { Bot, User, Info, FileText, ScanText } from "lucide-react";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { can } from "@/lib/rbac";
import { fmt } from "@/lib/utils";
import { Card, CardBody, CardHeader, DemoTag } from "@/components/ui";
import { KV, PageHeader, SimNote, StatusBadge, Timeline } from "@/components/data";
import { ActionButton } from "@/components/forms";
import { markCallReviewedAction } from "@/server/actions/ops";
import { AGENT_META } from "@/lib/agents";

export default async function CallPage({ params }: PageProps<"/calls/[id]">) {
  const user = await requirePage("calls:view");
  const { id } = await params;
  const db = getDb();
  const c = db.select().from(s.callRecords).where(eq(s.callRecords.id, id)).get();
  if (!c) notFound();
  const farmer = c.farmerId ? db.select().from(s.farmers).where(eq(s.farmers.id, c.farmerId)).get() : null;
  const acts = c.farmerId ? db.select().from(s.agentActivities).where(and(eq(s.agentActivities.relatedType, "farmer"), eq(s.agentActivities.relatedId, c.farmerId))).all() : [];
  return (
    <>
      <PageHeader eyebrow={<Link href="/calls">AI Calls</Link>} title={`Call ${c.id}`} tags={<><StatusBadge status={c.status} /><DemoTag kind="SIMULATED AI" /></>}
        description={`${c.callerName ?? "Unknown caller"} · ${c.phone} · ${fmt.dateTime(c.startedAt)} · ${Math.floor(c.durationSec / 60)}m ${c.durationSec % 60}s`}
        actions={c.reviewStatus === "pending" && can(user.role, "calls:write") && <ActionButton action={markCallReviewedAction} input={{ id: c.id }} variant="primary">Mark reviewed</ActionButton>} />
      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader title="Transcript" description="Scripted demonstration conversation" icon={<FileText />} />
          <CardBody className="space-y-3">
            {(c.transcript ?? []).map((l, i) => (
              <div key={i} className={`flex gap-2.5 ${l.speaker === "caller" ? "flex-row-reverse text-right" : ""}`}>
                <span className={`grid size-7 shrink-0 place-items-center rounded-full ${l.speaker === "agent" ? "bg-forest-900 text-emerald-300" : l.speaker === "system" ? "bg-sunken text-ink-3" : "bg-info-bg text-info"}`}>{l.speaker === "agent" ? <Bot className="size-3.5" /> : l.speaker === "system" ? <Info className="size-3.5" /> : <User className="size-3.5" />}</span>
                <div className={`max-w-[80%] rounded-xl px-3 py-2 text-[12.5px] ${l.speaker === "agent" ? "bg-surface-2" : l.speaker === "system" ? "bg-transparent italic text-ink-3" : "bg-info-bg/60"}`}>
                  <div>{l.text}</div><div className="mt-0.5 text-[10.5px] text-ink-3">{Math.floor(l.t / 60)}:{String(l.t % 60).padStart(2, "0")}</div>
                </div>
              </div>
            ))}
            {!c.transcript?.length && <p className="text-[12.5px] text-ink-3">No transcript (call {c.status}).</p>}
          </CardBody>
        </Card>
        <div className="space-y-5">
          <Card>
            <CardHeader title="Summary & outcome" icon={<ScanText />} />
            <CardBody className="space-y-4">
              <p className="text-[13px] leading-relaxed text-ink-2">{c.summary}</p>
              <KV items={[
                { label: "Caller type", value: c.isNewUser ? "New user" : "Existing farmer" }, { label: "Account result", value: fmt.label(c.accountResult) },
                { label: "Linked farmer", value: farmer ? <Link className="text-emerald-strong hover:underline" href={`/farmers/${farmer.id}`}>{farmer.fullName} ({farmer.id})</Link> : "—" },
                { label: "Review", value: <StatusBadge status={c.reviewStatus} /> },
              ]} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Extracted information" description="Structured fields from the conversation" action={<DemoTag kind="SIMULATED AI" />} />
            <CardBody>{c.extracted ? <KV items={Object.entries(c.extracted).map(([k, v]) => ({ label: fmt.label(k.replace(/([A-Z])/g, "_$1").toLowerCase()), value: v == null ? "—" : String(v) }))} /> : <p className="text-[12.5px] text-ink-3">Nothing extracted.</p>}</CardBody>
          </Card>
          {acts.length > 0 && (
            <Card>
              <CardHeader title="Agent hand-offs" />
              <CardBody><Timeline items={acts.map((a) => ({ id: a.id, title: <><b>{AGENT_META[a.agentKey]?.name ?? a.agentKey}</b> — {a.task}</>, meta: `${fmt.dateTime(a.startedAt)} · ${a.result ?? ""}`, tone: a.status === "completed" ? "ok" : a.status === "failed" ? "bad" : "warn" }))} /></CardBody>
            </Card>
          )}
          <SimNote kind="SIMULATED AI">In production this page would show the recording from the telephony provider and the speech-to-text output. Integration point: <code>src/server/services/voice.ts</code>.</SimNote>
        </div>
      </div>
    </>
  );
}
