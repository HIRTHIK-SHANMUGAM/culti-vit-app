"use client";
import * as React from "react";
import Link from "next/link";
import { AlertTriangle, Ban, CheckCircle2, Factory, Layers, Play, Pencil, Receipt, Users } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, DemoTag } from "@/components/ui";
import { DataTable, IdCell, KV, Kpi, PageHeader, SimNote, StatusBadge, Stepper, Timeline } from "@/components/data";
import { ActionButton, ConfirmButton, FormDialog } from "@/components/forms";
import { ProportionBar } from "@/components/charts";
import { BatchCompleteSchema, BatchCostSchema } from "@/lib/schemas";
import { fmt } from "@/lib/utils";
import { BATCH_STAGES } from "@/lib/flows";
import { cancelBatchAction, completeBatchAction, startBatchAction, updateBatchCostsAction } from "@/server/actions/ops";
import type * as S from "@/db/schema";
import type { BatchCost } from "@/lib/calc";

const costFields = [
  { name: "transportCost", label: "Transport (₹)", type: "number" },
  { name: "labourCost", label: "Labour (₹)", type: "number" },
  { name: "electricityKwh", label: "Electricity (kWh)", type: "number" },
  { name: "electricityCost", label: "Electricity (₹)", type: "number" },
  { name: "consumablesCost", label: "Consumables (₹)", type: "number" },
  { name: "otherCost", label: "Other processing (₹)", type: "number" },
] as const;

export function BatchDetail({ batch: b, machine, operator, product, cost, inputs, attribution, lot, sold, exceptions, audits, canWrite, canCosts }: {
  batch: typeof S.productionBatches.$inferSelect; machine: { id: string; name: string }; operator: string; product: typeof S.products.$inferSelect; cost: BatchCost;
  inputs: { id: string; lotId: string; qtyKg: number; unitCost: number; material: string; farmerId: string | null; farmer: string; collectionId: string | null; orderId: string | null }[];
  attribution: { farmerId: string; farmer: string; village: string; inputKg: number; sharePct: number; estimatedOutput: number }[];
  lot: typeof S.productLots.$inferSelect | null; sold: { id: string; salesOrderId: string; qty: number; unitPrice: number; lineTotal: number; unitCost: number; orderStatus: string; buyer: string }[];
  exceptions: (typeof S.exceptions.$inferSelect)[]; audits: { id: string; action: string; actor: string; at: string; reason: string | null }[]; canWrite: boolean; canCosts: boolean;
}) {
  const [completeOpen, setCompleteOpen] = React.useState(false);
  const [costOpen, setCostOpen] = React.useState(false);
  const cancelled = b.status === "cancelled";
  const rawCost = cost.components.find((c) => c.key === "rawMaterial")?.amount ?? 0;
  const over = ["maintenance", "depreciation", "other"];
  const bar = [...cost.components.filter((c) => !over.includes(c.key) && (c.amount ?? 0) > 0).map((c) => ({ label: c.label, value: c.amount ?? 0 })), { label: "Machinery, maintenance & other", value: cost.components.filter((c) => over.includes(c.key)).reduce((a, c) => a + (c.amount ?? 0), 0) }].filter((x) => x.value > 0);
  const soldQty = sold.reduce((a, x) => a + x.qty, 0);
  const revenue = sold.reduce((a, x) => a + x.lineTotal, 0);
  const defaultEnd = new Date().toISOString().slice(0, 16);
  return (
    <>
      <PageHeader eyebrow={<Link href="/machines?tab=batches">Production batches</Link>} title={`Batch ${b.id}`} tags={<StatusBadge status={b.status} />}
        description={`${product.name} on ${machine.name} · operator ${operator} · started ${fmt.dateTime(b.startAt)}`}
        actions={canWrite && (
          <div className="flex flex-wrap gap-2">
            {b.status === "planned" && <ActionButton action={startBatchAction} input={{ id: b.id }} variant="primary"><Play className="size-4" /> Start batch</ActionButton>}
            {b.status === "in_progress" && <Button onClick={() => setCompleteOpen(true)}><CheckCircle2 /> Complete batch</Button>}
            {["planned", "in_progress"].includes(b.status) && <ConfirmButton variant="outlineDanger" title="Cancel batch?" description="Reserved raw material is released back to inventory." action={cancelBatchAction} input={{ id: b.id }} requireReason confirmLabel="Cancel batch" danger icon={<Ban className="size-4" />}>Cancel</ConfirmButton>}
          </div>
        )} />
      <div className="mb-5 rounded-xl border border-line bg-surface p-4"><Stepper stages={BATCH_STAGES} current={b.status === "cancelled" ? "planned" : b.status} cancelled={cancelled} labels={{ planned: "Planned", in_progress: "In progress", completed: "Completed" }} />{cancelled && <p className="mt-2 text-[12px] text-bad">Cancelled — {b.notes}</p>}</div>

      {b.status === "completed" && !cost.complete && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-warn/30 bg-warn-bg px-4 py-3 text-[12.5px] text-warn"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><div><b>Cost incomplete — profit figures are provisional.</b> Missing: {cost.missing.join(", ")}. {canCosts && <button className="underline" onClick={() => setCostOpen(true)}>Enter costs</button>}</div></div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Input" value={b.inputQtyKg} format="kg" icon={<Layers />} hint={`${inputs.length} source lots`} />
        <Kpi label="Output" value={b.outputQty} icon={<Factory />} hint={b.outputQty ? `${product.unit} · yield ${cost.yieldPct ?? "—"}%` : "Not completed"} />
        <Kpi label="Total cost" value={cost.total} format="inr" icon={<Receipt />} tone={cost.complete ? undefined : "warn"} hint={cost.complete ? "All required components present" : "Provisional"} />
        <Kpi label="Cost per unit" value={cost.costPerUnit} format="inr2" hint={`per ${product.unit}`} />
        <Kpi label="Realised revenue from lot" value={revenue} format="inr" hint={sold.length ? `${fmt.num(soldQty)} ${product.unit} sold` : "No sales yet"} />
      </div>

      <div className="grid gap-5 xl:grid-cols-5">
        <div className="space-y-5 xl:col-span-3">
          <Card>
            <CardHeader title="Cost breakdown" description="Calculated by the shared cost library" icon={<Receipt />} action={canCosts && b.status === "completed" && <Button size="sm" variant="secondary" onClick={() => setCostOpen(true)}><Pencil /> Edit costs</Button>} />
            <CardBody>
              <ProportionBar format={fmt.inr} items={bar} />
              <table className="mt-4 w-full text-[12.5px]">
                <thead><tr className="border-b border-line text-left text-[11px] uppercase tracking-wide text-ink-3"><th className="py-1.5">Component</th><th>Basis</th><th className="text-right">Amount</th></tr></thead>
                <tbody>
                  {cost.components.map((c) => (
                    <tr key={c.key} className="border-b border-line/60"><td className="py-2 font-medium">{c.label}</td><td className="pr-3 text-ink-3">{c.basis}</td><td className="num text-right">{c.missing ? <Badge tone="warn" dot>Not recorded</Badge> : fmt.inr(c.amount ?? 0)}</td></tr>
                  ))}
                  <tr><td className="py-2 font-semibold" colSpan={2}>Total {cost.complete ? "" : "(known components)"}</td><td className="num text-right font-semibold">{fmt.inr(cost.total)}</td></tr>
                </tbody>
              </table>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Input lots" description="Raw material consumed or reserved by this batch" icon={<Layers />} />
            <DataTable rows={inputs} rowKey={(r) => r.id} dense columns={[
              { key: "lotId", header: "Lot", cell: (r) => <IdCell id={r.lotId} /> }, { key: "material", header: "Material" },
              { key: "farmer", header: "Farmer", cell: (r) => (r.farmerId ? <Link className="hover:underline" href={`/farmers/${r.farmerId}`}>{r.farmer}</Link> : "Unknown") },
              { key: "collectionId", header: "Collection", cell: (r) => (r.collectionId ? <IdCell id={r.collectionId} href={`/collections/${r.collectionId}`} /> : "—") },
              { key: "qtyKg", header: "Qty", align: "right", cell: (r) => fmt.kg(r.qtyKg) }, { key: "unitCost", header: "Rate / kg", align: "right", cell: (r) => fmt.inr2(r.unitCost) },
              { key: "value", header: "Value", align: "right", value: (r) => r.qtyKg * r.unitCost, cell: (r) => fmt.inr(r.qtyKg * r.unitCost) }]} />
            <div className="px-4 pb-3 text-[11.5px] text-ink-3">Raw-material cost {fmt.inr(rawCost)} = Σ lot quantity × the rate paid for that lot.</div>
          </Card>

          <Card>
            <CardHeader title="Farmer attribution" description="Proportional-input estimate" icon={<Users />} action={<Badge tone="warn">ESTIMATE</Badge>} />
            <CardBody>
              <SimNote kind="ESTIMATE">Material from several farmers is mixed during processing, so output cannot be traced to one farmer physically. Output is attributed to each farmer in proportion to the input quantity they supplied. Treat this as an estimate.</SimNote>
              {attribution.length === 0 ? <p className="mt-3 text-[12.5px] text-ink-3">Available after the batch is completed.</p> : (
                <div className="mt-3"><DataTable rows={attribution} rowKey={(r) => r.farmerId} dense columns={[
                  { key: "farmer", header: "Farmer", cell: (r) => <Link className="hover:underline" href={`/farmers/${r.farmerId}`}>{r.farmer}</Link> }, { key: "village", header: "Village" },
                  { key: "inputKg", header: "Input", align: "right", cell: (r) => fmt.kg(r.inputKg) }, { key: "sharePct", header: "Share", align: "right", cell: (r) => `${fmt.num(r.sharePct, 1)}%` },
                  { key: "estimatedOutput", header: `Est. output (${product.unit})`, align: "right", cell: (r) => fmt.num(r.estimatedOutput, 1) }]} /></div>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-5 xl:col-span-2">
          <Card><CardHeader title="Batch details" /><CardBody>
            <KV items={[{ label: "Machine", value: <Link className="hover:underline" href={`/machines/${machine.id}`}>{machine.name}</Link> }, { label: "Operator", value: operator }, { label: "Product", value: <Link className="hover:underline" href={`/products/${product.id}`}>{product.name}</Link> },
              { label: "Started", value: fmt.dateTime(b.startAt) }, { label: "Ended", value: b.endAt ? fmt.dateTime(b.endAt) : "—" }, { label: "Expected yield", value: product.expectedYieldPct ? `${product.expectedYieldPct}%` : "—" }, { label: "Electricity", value: b.electricityKwh ? `${fmt.num(b.electricityKwh)} kWh` : "—" }, { label: "Notes", value: b.notes ?? "—" }]} />
          </CardBody></Card>
          <Card><CardHeader title="Finished goods lot" description="Traceability to revenue" icon={<Factory />} /><CardBody className="space-y-3">
            {lot ? (<>
              <KV items={[{ label: "Product lot", value: <Link className="font-mono hover:underline" href={`/products/${product.id}?lot=${lot.id}`}>{lot.id}</Link> }, { label: "Manufactured", value: `${fmt.num(lot.manufacturedQty)} ${product.unit}` }, { label: "Available", value: `${fmt.num(lot.availableQty)} ${product.unit}` }, { label: "Unit cost", value: <>{fmt.inr2(lot.unitCost)} {!lot.costComplete && <Badge tone="warn">provisional</Badge>}</> }]} />
              <div className="text-[12px] font-medium text-ink-2">Sales from this lot</div>
              {sold.length === 0 ? <p className="text-[12.5px] text-ink-3">Not sold yet.</p> : sold.map((x) => (
                <Link key={x.id} href={`/sales/${x.salesOrderId}`} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-[12.5px] hover:bg-surface-2"><span><span className="font-mono">{x.salesOrderId}</span> · {x.buyer}<br /><span className="text-ink-3">{fmt.num(x.qty)} {product.unit} @ {fmt.inr2(x.unitPrice)}</span></span><span className="text-right"><b className="num">{fmt.inr(x.lineTotal)}</b><br /><StatusBadge status={x.orderStatus} /></span></Link>
              ))}
            </>) : <p className="text-[12.5px] text-ink-3">Created when the batch is completed.</p>}
          </CardBody></Card>
          {exceptions.length > 0 && <Card><CardHeader title="Related exceptions" /><CardBody className="space-y-2">{exceptions.map((e) => <Link key={e.id} href={`/exceptions/${e.id}`} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-[12.5px] hover:bg-surface-2"><span>{e.title}</span><StatusBadge status={e.status} /></Link>)}</CardBody></Card>}
          <Card><CardHeader title="Activity" /><CardBody>{audits.length === 0 ? <p className="text-[12.5px] text-ink-3">No audited changes.</p> : <Timeline items={audits.map((a) => ({ id: a.id, title: fmt.label(a.action), meta: `${a.actor} · ${fmt.dateTime(a.at)}`, body: a.reason ?? undefined }))} />}</CardBody></Card>
        </div>
      </div>

      <FormDialog open={completeOpen} onOpenChange={setCompleteOpen} title="Complete batch" description="Records output, creates the product lot and consumes reserved raw material." schema={BatchCompleteSchema} action={completeBatchAction}
        defaults={{ batchId: b.id, endAt: defaultEnd, transportCost: b.transportCost ?? undefined, labourCost: b.labourCost ?? undefined, electricityKwh: b.electricityKwh ?? undefined, electricityCost: b.electricityCost ?? undefined, consumablesCost: b.consumablesCost ?? undefined, otherCost: b.otherCost ?? undefined }}
        confirmNote="Leaving labour or electricity blank is allowed; the batch will be flagged as incomplete cost and an exception will be raised."
        fields={[{ name: "endAt", label: "Ended at", type: "datetime-local", required: true }, { name: "outputQty", label: `Output (${product.unit})`, type: "number", required: true }, ...costFields.map((f) => ({ ...f })), { name: "notes", label: "Notes", type: "textarea", span: 2 }]} />
      <FormDialog open={costOpen} onOpenChange={setCostOpen} title="Update batch costs" description="Re-prices the product lot and any sales cost-of-goods snapshots." schema={BatchCostSchema.extend({ batchId: BatchCompleteSchema.shape.batchId })} action={updateBatchCostsAction}
        defaults={{ batchId: b.id, transportCost: b.transportCost ?? undefined, labourCost: b.labourCost ?? undefined, electricityKwh: b.electricityKwh ?? undefined, electricityCost: b.electricityCost ?? undefined, consumablesCost: b.consumablesCost ?? undefined, otherCost: b.otherCost ?? undefined }}
        fields={costFields.map((f) => ({ ...f }))} />
    </>
  );
}
