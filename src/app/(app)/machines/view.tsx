"use client";
import * as React from "react";
import Link from "next/link";
import { Factory, Gauge, Plus, Play, AlertTriangle, Layers, Cpu } from "lucide-react";
import { Badge, Button, Card, DemoTag, Progress, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { DataTable, IdCell, Kpi, PageHeader, StatusBadge } from "@/components/data";
import { FormDialog, useAction } from "@/components/forms";
import { useTabParam } from "@/components/data/range-filter";
import { BatchSchema, MachineSchema } from "@/lib/schemas";
import { fmt, todayISO } from "@/lib/utils";
import { createBatchAction, createMachineAction, startBatchAction } from "@/server/actions/ops";
import type * as S from "@/db/schema";

type M = typeof S.machines.$inferSelect & { sinceService: number; remaining: number; depPerHour: number; maintPerHour: number; maintTotal: number; alerts: number };
type B = typeof S.productionBatches.$inferSelect & { machine: string; product: string; unit: string; operator: string; yieldPct: number | null; total: number | null; costPerUnit: number | null; complete: boolean | null };

export function MachinesView({ machines, batches, operators, products, lots, canWrite }: { machines: M[]; batches: B[]; operators: { value: string; label: string }[]; products: { value: string; label: string }[]; lots: { value: string; label: string; available: number }[]; canWrite: boolean }) {
  const [tab, setTab] = useTabParam("machines");
  const [open, setOpen] = React.useState(false);
  const start = useAction(startBatchAction);
  // simple multi-lot picker state for batch form (one lot + qty; more can be added in detail later)
  const [lotSel, setLotSel] = React.useState<{ lotId: string; qtyKg: number }[]>([{ lotId: "", qtyKg: 0 }]);
  const schema = React.useMemo(() => BatchSchema.omit({ inputs: true }), []);
  return (
    <>
      <PageHeader title="Production & Machines" description="Machine fleet, simulated sensor feeds, production batches and per-batch costing."
        actions={canWrite && <>
          <FormDialog title="Add machine" schema={MachineSchema} action={createMachineAction} trigger={<Button variant="secondary"><Plus /> Add machine</Button>} defaults={{ installedAt: todayISO(), salvageValue: 0, installationCost: 0 }}
            fields={[{ name: "name", label: "Name", required: true }, { name: "type", label: "Type", required: true, placeholder: "Pelletiser, Decorticator…" }, { name: "location", label: "Location", required: true }, { name: "installedAt", label: "Installed", type: "date", required: true },
              { name: "acquisitionCost", label: "Acquisition cost (₹)", type: "number", required: true }, { name: "installationCost", label: "Installation cost (₹)", type: "number", required: true }, { name: "salvageValue", label: "Salvage value (₹)", type: "number" }, { name: "usefulLifeHours", label: "Useful life (operating hours)", type: "number", required: true },
              { name: "serviceIntervalHours", label: "Service interval (hours)", type: "number", required: true }, { name: "notes", label: "Notes", type: "textarea" }]} />
          <FormDialog open={open} onOpenChange={setOpen} title="New production batch" description="Reserves the selected inventory lots. Start now to mark the machine running." schema={schema} action={createBatchAction} trigger={<Button><Plus /> New batch</Button>}
            defaults={{ startAt: new Date().toISOString().slice(0, 16), start: false }} transform={(v) => ({ ...v, inputs: lotSel.filter((l) => l.lotId && l.qtyKg > 0), startAt: v.startAt })}
            fields={[{ name: "machineId", label: "Machine", type: "select", required: true, options: machines.map((m) => ({ value: m.id, label: `${m.name} (${fmt.label(m.status)})` })) }, { name: "operatorId", label: "Machine operator", type: "select", required: true, options: operators },
              { name: "productId", label: "Product", type: "select", required: true, options: products }, { name: "startAt", label: "Start", type: "datetime-local", required: true }, { name: "start", label: "Start immediately", type: "switch" }]}>
            <div className="mt-4 space-y-2">
              <div className="text-[12px] font-medium text-ink-2">Input lots</div>
              {lotSel.map((l, i) => (
                <div key={i} className="grid grid-cols-[1fr_120px] gap-2">
                  <select aria-label="Inventory lot" className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-[13px]" value={l.lotId} onChange={(e) => { const lot = lots.find((x) => x.value === e.target.value); setLotSel((s) => s.map((x, j) => (j === i ? { lotId: e.target.value, qtyKg: Math.floor(lot?.available ?? 0) } : x))); }}><option value="">Select lot…</option>{lots.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select>
                  <input aria-label="Quantity kg" type="number" className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-[13px]" value={l.qtyKg || ""} placeholder="kg" onChange={(e) => setLotSel((s) => s.map((x, j) => (j === i ? { ...x, qtyKg: Number(e.target.value) } : x)))} />
                </div>
              ))}
              <Button type="button" size="sm" variant="ghost" onClick={() => setLotSel((s) => [...s, { lotId: "", qtyKg: 0 }])}><Plus /> Add lot</Button>
            </div>
          </FormDialog>
        </>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Machines running" value={machines.filter((m) => m.status === "running").length} icon={<Factory />} hint={`of ${machines.length}`} />
        <Kpi label="Offline / down" value={machines.filter((m) => ["offline", "down"].includes(m.status)).length} icon={<AlertTriangle />} tone="bad" />
        <Kpi label="Batches in progress" value={batches.filter((b) => b.status === "in_progress").length} icon={<Layers />} tone="info" hint={`${batches.filter((b) => b.status === "planned").length} planned`} />
        <Kpi label="Batches with incomplete cost" value={batches.filter((b) => b.complete === false).length} icon={<Gauge />} tone="warn" hint="Provisional product cost" />
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList><TabsTrigger value="machines" count={machines.length}>Machines</TabsTrigger><TabsTrigger value="batches" count={batches.length}>Production batches</TabsTrigger></TabsList>
        <TabsContent value="machines">
          <div className="grid gap-4 lg:grid-cols-3">
            {machines.map((m) => {
              const pct = Math.min(100, (m.sinceService / m.serviceIntervalHours) * 100);
              return (
                <Link key={m.id} href={`/machines/${m.id}`} className="group block">
                  <Card className="h-full p-5 transition group-hover:border-line-strong group-hover:shadow-[var(--shadow-pop)]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-forest-900 text-emerald-300"><Cpu className="size-5" /></span><div><div className="font-semibold">{m.name}</div><div className="text-[12px] text-ink-3">{m.type} · {m.id}</div></div></div>
                      <StatusBadge status={m.status} />
                    </div>
                    <div className="mt-4 space-y-3 text-[12.5px]">
                      <div><div className="mb-1 flex justify-between text-ink-3"><span>Service interval</span><span className="num">{fmt.num(m.sinceService, 1)} / {m.serviceIntervalHours} h</span></div><Progress value={pct} tone={pct >= 100 ? "bad" : pct > 85 ? "warn" : "brand"} label="Hours since last service" /></div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-lg bg-surface-2 py-2"><div className="num text-[15px] font-semibold">{fmt.num(m.operatingHours)}</div><div className="text-[10.5px] text-ink-3">operating h</div></div>
                        <div className="rounded-lg bg-surface-2 py-2"><div className="num text-[15px] font-semibold">₹{m.depPerHour}</div><div className="text-[10.5px] text-ink-3">deprec./h</div></div>
                        <div className="rounded-lg bg-surface-2 py-2"><div className="num text-[15px] font-semibold">₹{m.maintPerHour}</div><div className="text-[10.5px] text-ink-3">maint./h</div></div>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className={m.remaining < 0 ? "font-medium text-bad" : m.remaining < 10 ? "font-medium text-warn" : "text-ink-3"}>{m.remaining < 0 ? `Service overdue by ${fmt.num(-m.remaining, 1)} h` : `Service in ${fmt.num(m.remaining, 1)} h`}</span>
                        <span className="flex items-center gap-1.5">{m.alerts > 0 && <Badge tone="bad">{m.alerts} sensor alert{m.alerts > 1 ? "s" : ""}</Badge>}<DemoTag kind="SIMULATED" title="Sensor readings are simulated" /></span>
                      </div>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        </TabsContent>
        <TabsContent value="batches">
          <DataTable rows={batches} rowKey={(r) => r.id} rowHref={(r) => `/production/${r.id}`} exportName="production-batches" initialSort={{ key: "startAt", dir: "desc" }} searchKeys={["id", "machine", "product", "operator"]}
            filters={[{ key: "s", label: "Status", options: ["planned", "in_progress", "completed", "cancelled"].map((v) => ({ value: v, label: fmt.label(v) })), get: (r) => r.status }, { key: "m", label: "Machine", options: machines.map((m) => ({ value: m.name, label: m.name })), get: (r) => r.machine }]}
            columns={[
              { key: "id", header: "Batch", cell: (r) => <IdCell id={r.id} href={`/production/${r.id}`} /> }, { key: "product", header: "Product" }, { key: "machine", header: "Machine", hideOnMobile: true }, { key: "operator", header: "Operator", hideOnMobile: true },
              { key: "startAt", header: "Started", cell: (r) => fmt.dateTime(r.startAt) }, { key: "inputQtyKg", header: "Input", align: "right", cell: (r) => fmt.kg(r.inputQtyKg) },
              { key: "outputQty", header: "Output", align: "right", cell: (r) => (r.outputQty == null ? "—" : `${fmt.num(r.outputQty)} ${r.unit}`) }, { key: "yieldPct", header: "Yield", align: "right", cell: (r) => fmt.pct(r.yieldPct) },
              { key: "total", header: "Total cost", align: "right", cell: (r) => (r.total == null ? "—" : fmt.inr(r.total)) },
              { key: "costPerUnit", header: "Cost / unit", align: "right", cell: (r) => r.costPerUnit == null ? "—" : <span>{fmt.inr2(r.costPerUnit)}{r.complete === false && <Badge tone="warn" className="ml-1">Incomplete</Badge>}</span> },
              { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
              { key: "act", header: "", sortable: false, csv: false, cell: (r) => canWrite && r.status === "planned" ? <Button size="sm" variant="ghost" loading={start.pending} onClick={(e) => { e.stopPropagation(); start.run({ id: r.id }); }}><Play /> Start</Button> : null },
            ]} />
        </TabsContent>
      </Tabs>
    </>
  );
}
