"use client";
import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { AlertTriangle, ArrowRight, Check, CheckCircle2, ClipboardCheck, Mic, PhoneCall, Play, Search, Send, TriangleAlert, Wrench } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, DemoTag, Field, Input, NativeSelect } from "@/components/ui";
import { KV, SimNote } from "@/components/data";
import { AnswerView } from "@/components/ai";
import { fmt, cn } from "@/lib/utils";
import { economicsQuestionAction, landQuestionAction, planDispatchAction, planProcurementAction, runExceptionScanAction, runMaintenanceAgentAction, runVoiceCallAction, submitDispatchPlanAction, submitProcurementPlanAction } from "@/server/actions/ai";
import type { Answer } from "@/server/agents/runtime";
import type { ProcurementPlan } from "@/server/agents/procurement";
import type { DispatchPlan } from "@/server/agents/dispatch";

type Res<T> = { ok: true; data: T; message?: string } | { ok: false; error: string };
function useRun<I, T>(fn: (i: I) => Promise<Res<T>>) {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const run = React.useCallback(async (i: I): Promise<T | null> => {
    setPending(true); setError(null);
    try { const r = await fn(i); if (!r.ok) { setError(r.error); return null; } return r.data; }
    catch { setError("Unexpected error — please try again."); return null; }
    finally { setPending(false); }
  }, [fn]);
  return { run, pending, error };
}
const Err = ({ msg }: { msg: string | null }) => (msg ? <p role="alert" className="flex items-center gap-1.5 text-[12.5px] text-bad"><AlertTriangle className="size-3.5" />{msg}</p> : null);

// ───────────────────────── Q&A (land, economics) ─────────────────────────
export function QADemo({ kind, prompts, placeholder }: { kind: "land" | "economics"; prompts: string[]; placeholder: string }) {
  const [q, setQ] = React.useState("");
  const [log, setLog] = React.useState<{ q: string; a: Answer }[]>([]);
  const act = kind === "land" ? landQuestionAction : economicsQuestionAction;
  const { run, pending, error } = useRun(act as (i: unknown) => Promise<Res<Answer>>);
  const ask = async (text: string) => { const t = text.trim(); if (!t) return; const a = await run({ question: t }); if (a) { setLog((l) => [{ q: t, a }, ...l]); setQ(""); } };
  return (
    <div className="space-y-4">
      <form onSubmit={(e) => { e.preventDefault(); ask(q); }} className="flex gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label="Question" maxLength={300} />
        <Button type="submit" loading={pending} disabled={!q.trim()}><Send /> Ask</Button>
      </form>
      <div className="flex flex-wrap gap-1.5">{prompts.map((p) => <button key={p} onClick={() => ask(p)} disabled={pending} className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[12px] text-ink-2 transition hover:border-emerald hover:text-emerald-strong disabled:opacity-50">{p}</button>)}</div>
      <Err msg={error} />
      {log.map((l, i) => (
        <motion.div key={log.length - i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="rounded-xl border border-line bg-surface p-4">
          <div className="mb-3 text-[12px] font-medium text-ink-3">You asked: “{l.q}”</div>
          <AnswerView answer={l.a} onFollowUp={ask} />
        </motion.div>
      ))}
    </div>
  );
}

// ───────────────────────── Voice registration call ───────────────────────
type VoiceResult = Awaited<ReturnType<typeof runVoiceCallAction>> extends infer R ? (R extends { ok: true; data: infer D } ? D : never) : never;
export function VoiceDemo() {
  const [scenario, setScenario] = React.useState<"new_farmer" | "existing_farmer">("new_farmer");
  const { run, pending, error } = useRun(runVoiceCallAction as (i: unknown) => Promise<Res<VoiceResult>>);
  const [res, setRes] = React.useState<VoiceResult | null>(null);
  const [shown, setShown] = React.useState(0);
  const done = res && shown >= res.transcript.length;
  React.useEffect(() => {
    if (!res || shown >= res.transcript.length) return;
    const t = setTimeout(() => setShown((n) => n + 1), 650);
    return () => clearTimeout(t);
  }, [res, shown]);
  const start = async () => { setRes(null); setShown(0); const r = await run({ scenario }); if (r) setRes(r); };
  return (
    <div className="space-y-4">
      <SimNote kind="SIMULATED">There is no telephony integration. The conversation is scripted; the records it creates (call, pending farmer, land link, approval) are real rows in this demo database.</SimNote>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Scenario" className="w-72"><NativeSelect value={scenario} onChange={(e) => setScenario(e.target.value as typeof scenario)}><option value="new_farmer">New farmer — Pudhupalayam survey 124/2A</option><option value="existing_farmer">Existing farmer — payment enquiry</option></NativeSelect></Field>
        <Button onClick={start} loading={pending}><PhoneCall /> {res ? "Run another call" : "Start simulated call"}</Button>
        {res && scenario === "new_farmer" && <span className="text-[12px] text-ink-3">Run it twice to see duplicate detection.</span>}
      </div>
      <Err msg={error} />
      {res && (
        <div className="grid gap-4 lg:grid-cols-5">
          <Card className="lg:col-span-3"><CardHeader title="Call transcript" icon={<Mic />} action={<DemoTag kind="SIMULATED" />} />
            <CardBody className="space-y-2.5">
              {res.transcript.slice(0, shown).map((l, i) => (
                <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cn("flex", l.speaker === "caller" ? "justify-end" : "justify-start")}>
                  {l.speaker === "system" ? <div className="w-full rounded-lg border border-dashed border-violet-300 bg-violet-50 px-3 py-1.5 font-mono text-[11.5px] text-violet-800">{l.text}</div>
                    : <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2 text-[13px]", l.speaker === "caller" ? "rounded-br-md bg-forest-900 text-white" : "rounded-bl-md bg-surface-2 text-ink")}><div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide opacity-60">{l.speaker === "caller" ? "Caller" : "Voice agent"} · {l.t}s</div>{l.text}</div>}
                </motion.div>
              ))}
              {!done && <div className="text-[12px] text-ink-3">Call in progress…</div>}
            </CardBody></Card>
          <div className="space-y-4 lg:col-span-2">
            {done && (<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
              <Card><CardHeader title="Extracted details" /><CardBody><KV cols={1} items={Object.entries(res.extracted).map(([k, v]) => ({ label: fmt.label(k), value: String(v ?? "—") }))} /></CardBody></Card>
              <Card><CardHeader title="What the agents did" /><CardBody className="space-y-2">
                {res.steps.map((s, i) => <div key={i} className="flex gap-2 text-[12.5px]">{s.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" /> : <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" />}<span><b>{s.agent}:</b> {s.text}</span></div>)}
                {res.match && <div className="rounded-lg bg-emerald-soft px-3 py-2 text-[12px] text-emerald-strong">Registry match: {res.match.recordRef} · holder {res.match.holder} · {res.match.recordedAcres} ac recorded vs {res.match.declaredAcres} ac declared ({res.match.diffPct}% difference)</div>}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button asChild size="sm" variant="secondary"><Link href={`/calls/${res.callId}`}>Call record</Link></Button>
                  <Button asChild size="sm" variant="secondary"><Link href={`/farmers/${res.farmerId}`}>Farmer</Link></Button>
                  {res.approvalId && <Button asChild size="sm"><Link href={`/approvals?id=${res.approvalId}`}><ClipboardCheck /> Review approval</Link></Button>}
                </div>
              </CardBody></Card>
            </motion.div>)}
          </div>
        </div>
      )}
    </div>
  );
}

// ───────────────────────── Procurement planner ────────────────────────────
export function ProcurementDemo({ materials, defaultDate }: { materials: { value: string; label: string }[]; defaultDate: string }) {
  const [form, setForm] = React.useState({ materialId: materials[0]?.value ?? "", qtyKg: "8000", needBy: defaultDate });
  const [plan, setPlan] = React.useState<ProcurementPlan | null>(null);
  const [sent, setSent] = React.useState<string | null>(null);
  const gen = useRun(planProcurementAction as (i: unknown) => Promise<Res<ProcurementPlan>>);
  const sub = useRun(submitProcurementPlanAction as (i: unknown) => Promise<Res<{ approvalId: string }>>);
  const input = { materialId: form.materialId, qtyKg: Number(form.qtyKg), needBy: form.needBy };
  return (
    <div className="space-y-4">
      <div className="grid items-end gap-3 sm:grid-cols-4">
        <Field label="Material"><NativeSelect value={form.materialId} onChange={(e) => { setForm({ ...form, materialId: e.target.value }); setPlan(null); setSent(null); }}>{materials.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</NativeSelect></Field>
        <Field label="Quantity (kg)"><Input type="number" min="100" step="100" value={form.qtyKg} onChange={(e) => { setForm({ ...form, qtyKg: e.target.value }); setPlan(null); setSent(null); }} /></Field>
        <Field label="Needed by"><Input type="date" value={form.needBy} onChange={(e) => { setForm({ ...form, needBy: e.target.value }); setPlan(null); setSent(null); }} /></Field>
        <Button loading={gen.pending} onClick={async () => { setSent(null); const p = await gen.run(input); if (p) setPlan(p); }}><Search /> Generate plan</Button>
      </div>
      <Err msg={gen.error} />
      {plan && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[["Allocated", `${plan.allocatedKg.toLocaleString("en-IN")} kg`, plan.shortfallKg ? "warn" : "ok"], ["Shortfall", `${plan.shortfallKg.toLocaleString("en-IN")} kg`, plan.shortfallKg ? "bad" : "ok"], ["Estimated cost", fmt.inr(plan.estCost), ""], ["Average rate", `₹${plan.avgRate.toFixed(2)}/kg`, ""]].map(([l, v, t]) => <div key={l} className="rounded-xl border border-line bg-surface px-3 py-2.5"><div className="text-[11px] text-ink-3">{l}</div><div className={cn("num text-[17px] font-semibold", t === "bad" && "text-bad", t === "warn" && "text-warn")}>{v}</div></div>)}
          </div>
          {plan.rows.length === 0 ? <p className="text-[13px] text-ink-3">No farmers qualify. See skipped farmers below.</p> : (
            <div className="scrollbar-thin overflow-x-auto rounded-xl border border-line"><table className="w-full text-[12.5px] [&_td]:px-3 [&_th]:px-3 [&_td]:py-2"><thead><tr className="bg-surface-2 text-left text-[11px] uppercase tracking-wide text-ink-3"><th className="px-3 py-2">Farmer</th><th>Village</th><th className="text-right">Distance</th><th className="text-right">Available</th><th className="text-right">Allocate</th><th className="text-right">Rate</th><th className="pr-3 text-right">Value</th></tr></thead>
              <tbody>{plan.rows.map((r) => <tr key={r.farmerId} className="border-t border-line/70"><td className="px-3 py-2 font-medium"><Link href={`/farmers/${r.farmerId}`} className="hover:underline">{r.farmer}</Link></td><td>{r.village}</td><td className="num text-right">{r.distanceKm} km</td><td className="num text-right">{r.availableKg.toLocaleString("en-IN")} kg</td><td className="num text-right font-semibold">{r.allocateKg.toLocaleString("en-IN")} kg</td><td className="num text-right">₹{r.rate.toFixed(2)} <Badge tone={r.rateSource === "contract" ? "brand" : "neutral"} className="ml-1">{r.rateSource}</Badge></td><td className="num pr-3 text-right">{fmt.inr(r.value)}</td></tr>)}</tbody></table></div>
          )}
          <details className="rounded-xl border border-line bg-surface px-4 py-3 text-[12.5px]"><summary className="cursor-pointer font-medium">How the agent decided</summary><ul className="mt-2 list-disc space-y-1 pl-5 text-ink-2">{plan.rationale.map((r) => <li key={r}>{r}</li>)}</ul>{plan.skipped.length > 0 && <><div className="mt-3 font-medium">Not selected</div><ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink-3">{plan.skipped.map((s) => <li key={s.farmer}>{s.farmer} — {s.reason}</li>)}</ul></>}</details>
          {sent ? (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-ok/30 bg-ok-bg px-4 py-3 text-[13px] text-ok"><CheckCircle2 className="size-5" /> Submitted for approval. No order exists yet — it is created only when an administrator approves.<Button asChild size="sm"><Link href={`/approvals?id=${sent}`}>Open approval <ArrowRight /></Link></Button></div>
          ) : (
            <div className="flex flex-wrap items-center gap-3"><Button disabled={!plan.rows.length} loading={sub.pending} onClick={async () => { const r = await sub.run(input); if (r) setSent(r.approvalId); }}><ClipboardCheck /> Submit for approval</Button><span className="text-[12px] text-ink-3">The agent cannot create or send the order itself.</span><Err msg={sub.error} /></div>
          )}
        </motion.div>
      )}
    </div>
  );
}

// ───────────────────────── Dispatch planner ───────────────────────────────
export function DispatchDemo({ defaultDate }: { defaultDate: string }) {
  const [date, setDate] = React.useState(defaultDate);
  const [plan, setPlan] = React.useState<DispatchPlan | null>(null);
  const [sent, setSent] = React.useState<string | null>(null);
  const gen = useRun(planDispatchAction as (i: unknown) => Promise<Res<DispatchPlan>>);
  const sub = useRun(submitDispatchPlanAction as (i: unknown) => Promise<Res<{ approvalId: string }>>);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Collection date" className="w-48"><Input type="date" value={date} onChange={(e) => { setDate(e.target.value); setPlan(null); setSent(null); }} /></Field>
        <Button loading={gen.pending} onClick={async () => { setSent(null); const p = await gen.run({ date }); if (p) setPlan(p); }}><Search /> Plan collections</Button>
      </div>
      <Err msg={gen.error} />
      {plan && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
          {plan.rows.length === 0 ? <p className="text-[13px] text-ink-3">{plan.notes[0]}</p> : (
            <div className="scrollbar-thin overflow-x-auto rounded-xl border border-line"><table className="w-full text-[12.5px] [&_td]:px-3 [&_th]:px-3 [&_td]:py-2"><thead><tr className="bg-surface-2 text-left text-[11px] uppercase tracking-wide text-ink-3"><th className="px-3 py-2">Time</th><th>Farmer</th><th>Order</th><th className="text-right">Quantity</th><th className="text-right">Distance</th><th>Operator</th><th className="pr-3">Vehicle</th></tr></thead>
              <tbody>{plan.rows.map((r) => <tr key={r.allocationId} className="border-t border-line/70"><td className="num px-3 py-2 font-semibold">{r.time}</td><td>{r.farmer}<div className="text-[11px] text-ink-3">{r.village}</div></td><td><Link className="font-mono text-[12px] hover:underline" href={`/procurement/${r.orderId}`}>{r.orderId}</Link></td><td className="num text-right">{r.qtyKg.toLocaleString("en-IN")} kg</td><td className="num text-right">{r.distanceKm} km</td><td>{r.operator}</td><td className="pr-3">{r.vehicle}<div className="text-[11px] text-ink-3">cap {r.capacityKg.toLocaleString("en-IN")} kg</div></td></tr>)}</tbody></table></div>
          )}
          {plan.unassigned.length > 0 && <div className="rounded-xl border border-warn/30 bg-warn-bg px-4 py-3 text-[12.5px] text-warn"><b>Could not assign:</b><ul className="mt-1 list-disc pl-5">{plan.unassigned.map((u) => <li key={u.farmer}>{u.farmer} ({u.qtyKg.toLocaleString("en-IN")} kg) — {u.reason}</li>)}</ul></div>}
          <ul className="list-disc space-y-0.5 pl-5 text-[12px] text-ink-3">{plan.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          {sent ? <div className="flex flex-wrap items-center gap-3 rounded-xl border border-ok/30 bg-ok-bg px-4 py-3 text-[13px] text-ok"><CheckCircle2 className="size-5" /> Submitted. Assignments are created only after approval.<Button asChild size="sm"><Link href={`/approvals?id=${sent}`}>Open approval <ArrowRight /></Link></Button></div>
            : <div className="flex flex-wrap items-center gap-3"><Button disabled={!plan.rows.length} loading={sub.pending} onClick={async () => { const r = await sub.run({ date }); if (r) setSent(r.approvalId); }}><ClipboardCheck /> Submit for approval</Button><Err msg={sub.error} /></div>}
        </motion.div>
      )}
    </div>
  );
}

// ───────────────────────── Maintenance + exception agents ─────────────────
export function MaintenanceDemo() {
  type R = { findings: { machineName: string; rule: string; detail: string; severity: string }[]; created: { machine: string; task: string; rule: string; maintenanceId: string; approvalId: string }[]; skipped: { machine: string; rule: string; reason: string }[] };
  const { run, pending, error } = useRun(runMaintenanceAgentAction as unknown as () => Promise<Res<R>>);
  const [res, setRes] = React.useState<R | null>(null);
  return (
    <div className="space-y-4">
      <SimNote kind="RULE-BASED">Transparent thresholds only: service interval exceeded, service due within 10 operating hours, simulated sensor limits crossed. This is not predictive maintenance.</SimNote>
      <Button loading={pending} onClick={async () => { const r = await run(undefined as never); if (r) setRes(r); }}><Wrench /> Run maintenance rules</Button>
      <Err msg={error} />
      {res && (<div className="space-y-3">
        <p className="text-[13px]"><b>{res.findings.length}</b> finding(s) · <b>{res.created.length}</b> draft task(s) created · {res.skipped.length} skipped</p>
        {res.created.map((c) => <div key={c.maintenanceId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-3"><div className="text-[12.5px]"><div className="font-medium">{c.machine}: {c.task}</div><div className="text-ink-3">{c.rule} · draft {c.maintenanceId}</div></div><Button asChild size="sm"><Link href={`/approvals?id=${c.approvalId}`}>Review <ArrowRight /></Link></Button></div>)}
        {res.skipped.length > 0 && <details className="text-[12px] text-ink-3"><summary className="cursor-pointer">Skipped ({res.skipped.length})</summary><ul className="mt-1 list-disc pl-5">{res.skipped.map((s, i) => <li key={i}>{s.machine} — {s.reason}</li>)}</ul></details>}
        {res.created.length === 0 && <p className="text-[12.5px] text-ink-3">Nothing new to draft — existing tasks already cover the findings.</p>}
      </div>)}
    </div>
  );
}

export function ExceptionDemo() {
  type R = { candidates: number; alreadyTracked: number; remaining: number; created: { id: string; title: string; severity: string; approvalId: string }[] };
  const { run, pending, error } = useRun(runExceptionScanAction as unknown as () => Promise<Res<R>>);
  const [res, setRes] = React.useState<R | null>(null);
  return (
    <div className="space-y-4">
      <SimNote kind="SIMULATED">Checks: weight discrepancy, missing farmer confirmation, low raw stock, overdue farmer payments, land-area mismatch, incomplete batch cost, unreconciled payments and sales below cost. Findings are saved as <b>drafts</b>; they only become exceptions when you confirm them.</SimNote>
      <Button loading={pending} onClick={async () => { const r = await run(undefined as never); if (r) setRes(r); }}><Search /> Scan for exceptions</Button>
      <Err msg={error} />
      {res && (<div className="space-y-3">
        <p className="text-[13px]"><b>{res.candidates}</b> candidate(s) · {res.alreadyTracked} already tracked · <b>{res.created.length}</b> new draft(s){res.remaining > 0 && ` · ${res.remaining} more on the next run`}</p>
        {res.created.map((c) => <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-3"><div className="text-[12.5px]"><div className="font-medium">{c.title}</div><div className="text-ink-3">Draft {c.id} · {fmt.label(c.severity)} severity</div></div><div className="flex gap-2"><Button asChild size="sm" variant="secondary"><Link href={`/exceptions/${c.id}`}>Open</Link></Button><Button asChild size="sm"><Link href={`/approvals?id=${c.approvalId}`}>Review</Link></Button></div></div>)}
        {res.created.length === 0 && <p className="flex items-center gap-1.5 text-[12.5px] text-ink-3"><Check className="size-4" /> All findings are already tracked as exceptions.</p>}
      </div>)}
    </div>
  );
}

