"use client";
import * as React from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Package, Plus, Wrench } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, DemoTag, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { DataTable, IdCell, Kpi, PageHeader, SimNote, StatusBadge } from "@/components/data";
import { FormDialog, useAction } from "@/components/forms";
import { useTabParam } from "@/components/data/range-filter";
import { MaintenanceCompleteSchema, MaintenanceSchema, SpareAdjustSchema } from "@/lib/schemas";
import { fmt, todayISO } from "@/lib/utils";
import { completeMaintenanceAction, adjustSpareAction, scheduleMaintenanceAction } from "@/server/actions/ops";
import type * as S from "@/db/schema";
import type { MaintenanceFinding } from "@/server/services/production";

type Task = typeof S.maintenanceRecords.$inferSelect & { machine: string };

export function MaintenanceView({ tasks, findings, parts, machines, canWrite }: { tasks: Task[]; findings: MaintenanceFinding[]; parts: (typeof S.spareParts.$inferSelect)[]; machines: { value: string; label: string }[]; canWrite: boolean }) {
  const [tab, setTab] = useTabParam("tasks");
  const [done, setDone] = React.useState<Task | null>(null);
  const [adjust, setAdjust] = React.useState<(typeof parts)[number] | null>(null);
  const create = useAction(scheduleMaintenanceAction);
  const open = tasks.filter((t) => ["draft", "scheduled", "in_progress"].includes(t.status));
  const low = parts.filter((p) => p.qty <= p.reorderLevel);
  return (
    <>
      <PageHeader title="Maintenance & Spares" description="Rule-based maintenance checks, service tasks and spare-part stock. Rules are transparent thresholds, not predictive AI."
        actions={canWrite && <FormDialog title="Schedule maintenance" schema={MaintenanceSchema} action={scheduleMaintenanceAction} trigger={<Button><Plus /> Schedule task</Button>} defaults={{ type: "scheduled" }}
          fields={[{ name: "machineId", label: "Machine", type: "select", options: machines, required: true }, { name: "task", label: "Task", required: true }, { name: "type", label: "Type", type: "select", options: ["scheduled", "repair", "inspection"].map((v) => ({ value: v, label: fmt.label(v) })) }, { name: "scheduledDate", label: "Scheduled date", type: "date" }, { name: "dueHours", label: "Or at operating hours", type: "number" }, { name: "responsible", label: "Responsible" }, { name: "notes", label: "Notes", type: "textarea" }]} />} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Open tasks" value={open.length} icon={<Wrench />} />
        <Kpi label="Rule findings" value={findings.length} icon={<AlertTriangle />} tone={findings.length ? "warn" : undefined} hint="Evaluated now" />
        <Kpi label="Low-stock spares" value={low.length} icon={<Package />} tone={low.length ? "bad" : undefined} hint="At or below reorder level" />
        <Kpi label="Maintenance spend" value={tasks.filter((t) => t.status === "completed").reduce((a, t) => a + (t.cost ?? 0), 0)} format="inrCompact" hint="Completed tasks" />
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList><TabsTrigger value="tasks" count={tasks.length}>Tasks</TabsTrigger><TabsTrigger value="findings" count={findings.length}>Rule findings</TabsTrigger><TabsTrigger value="spares" count={parts.length}>Spare parts</TabsTrigger></TabsList>
        <TabsContent value="tasks">
          <DataTable rows={tasks} rowKey={(r) => r.id} exportName="maintenance" searchKeys={["machine", "task", "id"]} initialSort={{ key: "scheduledDate", dir: "desc" }}
            filters={[{ key: "status", label: "Status", get: (r) => r.status, options: ["draft", "scheduled", "in_progress", "completed", "cancelled"].map((v) => ({ value: v, label: fmt.label(v) })) }]}
            columns={[{ key: "id", header: "ID", cell: (r) => <IdCell id={r.id} /> }, { key: "machine", header: "Machine", cell: (r) => <Link className="hover:underline" href={`/machines/${r.machineId}`}>{r.machine}</Link> }, { key: "task", header: "Task" }, { key: "type", header: "Type", value: (r) => fmt.label(r.type) },
              { key: "scheduledDate", header: "Due", value: (r) => r.scheduledDate ?? "", cell: (r) => (r.scheduledDate ? fmt.date(r.scheduledDate) : r.dueHours ? `@ ${r.dueHours} h` : "—") }, { key: "cost", header: "Cost", align: "right", cell: (r) => (r.cost ? fmt.inr(r.cost) : "—") },
              { key: "source", header: "Source", cell: (r) => (r.source === "manual" ? "Manual" : <Badge tone="brand">{r.source === "agent" ? "AI draft" : "Rule"}</Badge>) }, { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
              { key: "act", header: "", csv: false, sortable: false, align: "right", cell: (r) => canWrite && ["scheduled", "in_progress"].includes(r.status) ? <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); setDone(r); }}><CheckCircle2 /> Complete</Button> : r.status === "draft" ? <Link href="/approvals" className="text-[12px] text-info underline">Awaiting approval</Link> : null }]} />
        </TabsContent>
        <TabsContent value="findings">
          <SimNote kind="RULE-BASED">Rules: service due within 7 days or 10 operating hours; hours since service beyond the interval; sensor reading outside configured limits; machine down. Findings become tasks only when you create them.</SimNote>
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {findings.length === 0 && <Card><CardBody className="text-[13px] text-ink-3">No findings — all machines within thresholds.</CardBody></Card>}
            {findings.map((f) => (
              <Card key={f.ruleKey}><CardHeader title={f.machineName} description={f.rule} action={<Badge tone={f.severity === "high" ? "bad" : "warn"} dot>{fmt.label(f.severity)}</Badge>} />
                <CardBody className="space-y-3 text-[12.5px]"><div className="font-medium">{f.detail}</div><div className="text-ink-2">{f.recommendation}</div>
                  <div className="flex flex-wrap gap-1.5">{Object.entries(f.evidence).map(([k, v]) => <span key={k} className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] text-ink-2">{fmt.label(k)}: <b>{String(v)}</b></span>)}</div>
                  {canWrite && <Button size="sm" variant="secondary" loading={create.pending} onClick={() => create.run({ machineId: f.machineId, task: f.recommendation.slice(0, 120), type: "scheduled", scheduledDate: todayISO(), notes: `Created from rule: ${f.rule}. ${f.detail}` })}><Plus /> Create task</Button>}</CardBody></Card>
            ))}
          </div>
        </TabsContent>
        <TabsContent value="spares">
          <DataTable rows={parts} rowKey={(r) => r.id} exportName="spare-parts" searchKeys={["name", "machineCompat"]}
            columns={[{ key: "id", header: "ID", cell: (r) => <IdCell id={r.id} /> }, { key: "name", header: "Part" }, { key: "machineCompat", header: "Compatible with" }, { key: "qty", header: "In stock", align: "right", cell: (r) => <span className={r.qty <= r.reorderLevel ? "font-semibold text-bad" : ""}>{r.qty}</span> }, { key: "reorderLevel", header: "Reorder at", align: "right" },
              { key: "unitCost", header: "Unit cost", align: "right", cell: (r) => fmt.inr(r.unitCost) }, { key: "lastReplacedAt", header: "Last used", cell: (r) => fmt.date(r.lastReplacedAt) }, { key: "st", header: "Stock", value: (r) => (r.qty <= r.reorderLevel ? "Low" : "OK"), cell: (r) => (r.qty <= r.reorderLevel ? <Badge tone="bad" dot>Low</Badge> : <Badge tone="ok" dot>OK</Badge>) },
              { key: "act", header: "", csv: false, sortable: false, align: "right", cell: (r) => canWrite && <Button size="sm" variant="ghost" onClick={() => setAdjust(r)}>Adjust</Button> }]} />
        </TabsContent>
      </Tabs>
      {done && <FormDialog open onOpenChange={(o) => !o && setDone(null)} title={`Complete ${done.id}`} description={`${done.machine} — ${done.task}`} schema={MaintenanceCompleteSchema} action={completeMaintenanceAction} onDone={() => setDone(null)}
        defaults={{ id: done.id, completedAt: todayISO(), cost: done.cost ?? 0, responsible: done.responsible ?? "" }} confirmNote="Completing a service task resets the machine's hours-since-service baseline."
        fields={[{ name: "completedAt", label: "Completed on", type: "date", required: true }, { name: "cost", label: "Cost (₹)", type: "number", required: true }, { name: "responsible", label: "Done by" }, { name: "partId", label: "Spare part used", type: "select", options: parts.map((p) => ({ value: p.id, label: `${p.name} (${p.qty} in stock)` })) }, { name: "partQty", label: "Part quantity", type: "number" }, { name: "notes", label: "Notes", type: "textarea" }]} />}
      {adjust && <FormDialog open onOpenChange={(o) => !o && setAdjust(null)} title={`Adjust stock — ${adjust.name}`} description={`Currently ${adjust.qty} in stock`} schema={SpareAdjustSchema} action={adjustSpareAction} onDone={() => setAdjust(null)} defaults={{ partId: adjust.id }}
        fields={[{ name: "delta", label: "Change (+ add / − remove)", type: "number", required: true }, { name: "reason", label: "Reason", type: "textarea", required: true }]} />}
    </>
  );
}
