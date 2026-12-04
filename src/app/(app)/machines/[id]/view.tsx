"use client";
import * as React from "react";
import Link from "next/link";
import { Activity, AlertTriangle, Cpu, Plus, Wrench, Zap, Clock, Coins, ShieldAlert } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, DemoTag, NativeSelect, Progress, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { DataTable, IdCell, KV, Kpi, PageHeader, SimNote, StatusBadge } from "@/components/data";
import { FormDialog, useAction } from "@/components/forms";
import { TrendLine } from "@/components/charts";
import { useTabParam } from "@/components/data/range-filter";
import { MaintenanceSchema, SensorSchema } from "@/lib/schemas";
import { fmt, cn } from "@/lib/utils";
import { addSensorAction, scheduleMaintenanceAction, setMachineStatusAction, simulateReadingAction } from "@/server/actions/ops";
import type * as S from "@/db/schema";
import type { MaintenanceFinding } from "@/server/services/production";

type Sensor = typeof S.sensors.$inferSelect & { readings: { t: string; v: number }[] };

export function MachineDetail({ machine: m, summary, maintenance, sensors, batches, shifts, downtime, findings, parts, canWrite, canMaint }: {
  machine: typeof S.machines.$inferSelect; summary: { sinceService: number; remaining: number; depPerHour: number; maintPerHour: number; maintTotal: number }; maintenance: (typeof S.maintenanceRecords.$inferSelect)[]; sensors: Sensor[];
  batches: (typeof S.productionBatches.$inferSelect & { product: string; unit: string; total: number | null; costPerUnit: number | null; complete: boolean | null })[]; shifts: (typeof S.machineShifts.$inferSelect & { operator: string })[];
  downtime: (typeof S.machineDowntime.$inferSelect)[]; findings: MaintenanceFinding[]; parts: (typeof S.spareParts.$inferSelect)[]; canWrite: boolean; canMaint: boolean;
}) {
  const [tab, setTab] = useTabParam("overview");
  const status = useAction(setMachineStatusAction);
  const sim = useAction(simulateReadingAction);
  const pct = Math.min(100, (summary.sinceService / m.serviceIntervalHours) * 100);
  const dep = m.acquisitionCost + m.installationCost - m.salvageValue;
  return (
    <>
      <PageHeader eyebrow={<Link href="/machines">Production & Machines</Link>} title={m.name} tags={<><StatusBadge status={m.status} /><DemoTag kind="SIMULATED" title="Sensor feed is simulated" /></>}
        description={`${m.type} · ${m.id} · ${m.location} · installed ${fmt.date(m.installedAt)}`}
        actions={canWrite && <div className="flex items-center gap-2"><span className="text-[12px] text-ink-3">Set status</span><NativeSelect aria-label="Machine status" className="w-40" value={m.status} disabled={status.pending} onChange={(e) => status.run({ machineId: m.id, status: e.target.value, reason: `Status set manually to ${e.target.value}` })}>{["running", "idle", "maintenance", "offline", "down"].map((v) => <option key={v} value={v}>{fmt.label(v)}</option>)}</NativeSelect></div>} />
      {findings.length > 0 && (
        <div className="mb-5 space-y-2">
          {findings.map((f) => <div key={f.ruleKey} className={cn("flex items-start gap-3 rounded-xl border px-4 py-3 text-[12.5px]", f.severity === "high" ? "border-bad/25 bg-bad-bg text-bad" : "border-warn/30 bg-warn-bg text-warn")}><ShieldAlert className="mt-0.5 size-4 shrink-0" /><div><b>{f.detail}</b> — {f.rule}. <span className="text-ink-2">{f.recommendation}</span> <DemoTag kind="RULE-BASED" /></div></div>)}
        </div>
      )}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Operating hours" value={m.operatingHours} icon={<Clock />} hint={`${fmt.num(summary.sinceService, 1)} h since service`} />
        <Kpi label="Next service" value={summary.remaining} icon={<Wrench />} tone={summary.remaining < 0 ? "bad" : summary.remaining < 10 ? "warn" : undefined} hint={summary.remaining < 0 ? "hours overdue (negative)" : "operating hours remaining"} />
        <Kpi label="Depreciation / hour" value={summary.depPerHour} format="inr2" icon={<Coins />} hint="Straight-line by hours" />
        <Kpi label="Maintenance / hour" value={summary.maintPerHour} format="inr2" icon={<Zap />} hint={`${fmt.inr(summary.maintTotal)} completed work`} />
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="sensors" count={sensors.length}>Sensors</TabsTrigger><TabsTrigger value="shifts" count={shifts.length}>Shifts</TabsTrigger>
          <TabsTrigger value="batches" count={batches.length}>Batches</TabsTrigger><TabsTrigger value="maintenance" count={maintenance.length}>Maintenance</TabsTrigger><TabsTrigger value="downtime" count={downtime.length}>Downtime</TabsTrigger><TabsTrigger value="costs">Cost model</TabsTrigger>
        </TabsList>
        <TabsContent value="overview">
          <div className="grid gap-5 lg:grid-cols-2">
            <Card><CardHeader title="Machine details" icon={<Cpu />} /><CardBody>
              <KV items={[{ label: "ID", value: m.id, mono: true }, { label: "Type", value: m.type }, { label: "Location", value: m.location }, { label: "Installed", value: fmt.date(m.installedAt) }, { label: "Last service", value: `${fmt.date(m.lastServiceDate)} @ ${fmt.num(m.lastServiceHours, 1)} h` }, { label: "Service interval", value: `${m.serviceIntervalHours} h` }, { label: "Useful life", value: `${fmt.num(m.usefulLifeHours)} h` }, { label: "Notes", value: m.notes ?? "—" }]} />
              <div className="mt-5"><div className="mb-1 flex justify-between text-[12px] text-ink-3"><span>Hours since last service</span><span className="num">{fmt.num(summary.sinceService, 1)} / {m.serviceIntervalHours} h</span></div><Progress value={pct} tone={pct >= 100 ? "bad" : pct > 85 ? "warn" : "brand"} label="Service progress" /></div>
            </CardBody></Card>
            <Card><CardHeader title="Latest sensor state" description="Simulated readings" icon={<Activity />} action={<DemoTag kind="SIMULATED" />} /><CardBody className="space-y-2">
              {sensors.map((sn) => { const last = sn.readings.at(-1); const bad = last && ((sn.warnMax != null && last.v > sn.warnMax) || (sn.warnMin != null && last.v < sn.warnMin)); return (
                <div key={sn.id} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-[12.5px]"><span>{sn.label}</span><span className="flex items-center gap-2"><b className="num">{last ? `${last.v} ${sn.unit}` : "—"}</b>{bad ? <Badge tone="bad" dot>Out of range</Badge> : <Badge tone="ok" dot>Normal</Badge>}</span></div>
              ); })}
              {sensors.length === 0 && <p className="text-[12.5px] text-ink-3">No sensors configured.</p>}
            </CardBody></Card>
          </div>
        </TabsContent>
        <TabsContent value="sensors">
          <div className="mb-3 space-y-3">
            <SimNote kind="SIMULATED">Sensor values are produced by a simulator. No IoT gateway is connected. Warning limits are configurable; crossing a limit opens an exception.</SimNote>
            {canWrite && <div className="flex justify-end"><FormDialog title="Configure sensor" schema={SensorSchema} action={addSensorAction} trigger={<Button variant="secondary"><Plus /> Add sensor</Button>} defaults={{ machineId: m.id }}
              fields={[{ name: "type", label: "Type", required: true, placeholder: "temperature" }, { name: "label", label: "Label", required: true }, { name: "unit", label: "Unit", required: true }, { name: "warnMin", label: "Warning min", type: "number" }, { name: "warnMax", label: "Warning max", type: "number" }]} /></div>}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {sensors.map((sn) => {
              const last = sn.readings.at(-1);
              return (
                <Card key={sn.id}>
                  <CardHeader title={sn.label} description={`${sn.type} · limits ${sn.warnMin ?? "−"} to ${sn.warnMax ?? "−"} ${sn.unit}`} action={<div className="flex items-center gap-2"><DemoTag kind="SIMULATED" />{canWrite && sn.warnMax != null && <Button size="sm" variant="ghost" loading={sim.pending} title="Inject a simulated out-of-range reading" onClick={() => sim.run({ sensorId: sn.id, value: Math.round(sn.warnMax! * 1.15 * 10) / 10 })}><AlertTriangle /> Simulate breach</Button>}</div>} />
                  <CardBody>
                    <div className="mb-1 num text-[22px] font-semibold">{last ? last.v : "—"} <span className="text-[13px] font-normal text-ink-3">{sn.unit}</span></div>
                    <TrendLine data={sn.readings} xKey="t" series={[{ key: "v", label: sn.label }]} height={150} labelFormat={(t) => fmt.dateTime(t).slice(0, 12)} format={(n) => `${n} ${sn.unit}`} refLines={sn.warnMax != null ? [{ y: sn.warnMax, label: "max" }] : undefined} xLabel="Time" />
                  </CardBody>
                </Card>
              );
            })}
          </div>
        </TabsContent>
        <TabsContent value="shifts">
          <DataTable rows={shifts} rowKey={(r) => r.id} initialSort={{ key: "date", dir: "desc" }} columns={[{ key: "id", header: "Shift", cell: (r) => <IdCell id={r.id} /> }, { key: "date", header: "Date", cell: (r) => fmt.date(r.date) }, { key: "time", header: "Time", value: (r) => r.startTime, cell: (r) => `${r.startTime}–${r.endTime}` }, { key: "operator", header: "Operator" }, { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> }, { key: "handoverNotes", header: "Handover", cell: (r) => <span className="line-clamp-1 max-w-72">{r.handoverNotes ?? "—"}</span> }]} />
        </TabsContent>
        <TabsContent value="batches">
          <DataTable rows={batches} rowKey={(r) => r.id} rowHref={(r) => `/production/${r.id}`} initialSort={{ key: "startAt", dir: "desc" }} columns={[
            { key: "id", header: "Batch", cell: (r) => <IdCell id={r.id} href={`/production/${r.id}`} /> }, { key: "product", header: "Product" }, { key: "startAt", header: "Started", cell: (r) => fmt.dateTime(r.startAt) }, { key: "inputQtyKg", header: "Input", align: "right", cell: (r) => fmt.kg(r.inputQtyKg) },
            { key: "outputQty", header: "Output", align: "right", cell: (r) => (r.outputQty == null ? "—" : `${fmt.num(r.outputQty)} ${r.unit}`) }, { key: "costPerUnit", header: "Cost / unit", align: "right", cell: (r) => (r.costPerUnit == null ? "—" : fmt.inr2(r.costPerUnit)) }, { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> }]} />
        </TabsContent>
        <TabsContent value="maintenance">
          {canMaint && <div className="mb-3 flex justify-end"><FormDialog title="Schedule maintenance" schema={MaintenanceSchema} action={scheduleMaintenanceAction} trigger={<Button><Plus /> Schedule</Button>} defaults={{ machineId: m.id, type: "scheduled" }}
            fields={[{ name: "task", label: "Task", required: true, span: 2 }, { name: "type", label: "Type", type: "select", options: ["scheduled", "repair", "inspection"].map((v) => ({ value: v, label: fmt.label(v) })) }, { name: "scheduledDate", label: "Scheduled date", type: "date" }, { name: "dueHours", label: "Or at operating hours", type: "number" }, { name: "responsible", label: "Responsible" }, { name: "notes", label: "Notes", type: "textarea" }]} /></div>}
          <DataTable rows={maintenance} rowKey={(r) => r.id} columns={[{ key: "id", header: "ID", cell: (r) => <IdCell id={r.id} /> }, { key: "task", header: "Task" }, { key: "type", header: "Type", value: (r) => fmt.label(r.type) }, { key: "scheduledDate", header: "Scheduled", cell: (r) => fmt.date(r.scheduledDate) }, { key: "completedAt", header: "Completed", cell: (r) => fmt.date(r.completedAt) }, { key: "cost", header: "Cost", align: "right", cell: (r) => (r.cost ? fmt.inr(r.cost) : "—") }, { key: "source", header: "Source", cell: (r) => r.source === "manual" ? "Manual" : <Badge tone="brand">{r.source === "agent" ? "AI draft" : "Rule"}</Badge> }, { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> }]} />
          <p className="mt-2 text-[11.5px] text-ink-3">Complete tasks from <Link href="/maintenance" className="underline">Maintenance & Spares</Link>. Compatible spares: {parts.map((p) => p.name).join(", ") || "none"}.</p>
        </TabsContent>
        <TabsContent value="downtime">
          <DataTable rows={downtime} rowKey={(r) => r.id} emptyTitle="No downtime recorded" columns={[{ key: "startAt", header: "Started", cell: (r) => fmt.dateTime(r.startAt) }, { key: "endAt", header: "Ended", cell: (r) => (r.endAt ? fmt.dateTime(r.endAt) : <Badge tone="bad" dot>Ongoing</Badge>) }, { key: "hours", header: "Hours", align: "right", cell: (r) => (r.hours == null ? "—" : fmt.num(r.hours, 1)) }, { key: "reason", header: "Reason" }]} />
        </TabsContent>
        <TabsContent value="costs">
          <Card><CardHeader title="Machinery cost allocation model" description="How this machine contributes to product cost" icon={<Coins />} /><CardBody className="space-y-4">
            <KV items={[{ label: "Acquisition cost", value: fmt.inr(m.acquisitionCost) }, { label: "Installation cost", value: fmt.inr(m.installationCost) }, { label: "Salvage value", value: fmt.inr(m.salvageValue) }, { label: "Useful life", value: `${fmt.num(m.usefulLifeHours)} operating hours` }, { label: "Depreciable base", value: fmt.inr(dep) }, { label: "Method", value: "Straight-line by operating hours" }]} cols={3} />
            <div className="rounded-lg bg-surface-2 p-4 text-[12.5px] leading-relaxed">
              <b>Depreciation / hour</b> = (acquisition + installation − salvage) ÷ useful life hours = {fmt.inr(dep)} ÷ {fmt.num(m.usefulLifeHours)} = <b>{fmt.inr2(summary.depPerHour)}</b><br />
              <b>Maintenance / hour</b> = completed maintenance cost ÷ operating hours = {fmt.inr(summary.maintTotal)} ÷ {fmt.num(m.operatingHours)} = <b>{fmt.inr2(summary.maintPerHour)}</b><br />
              Each batch is charged these hourly rates × its run time. The purchase price itself is tracked as an asset and is never charged to a single batch.
            </div>
          </CardBody></Card>
        </TabsContent>
      </Tabs>
    </>
  );
}
