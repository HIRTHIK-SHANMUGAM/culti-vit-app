"use client";
import * as React from "react";
import Link from "next/link";
import { ChevronDown, Pencil, Route } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader } from "@/components/ui";
import { IdCell, KV, Kpi, PageHeader, SimNote, StatusBadge } from "@/components/data";
import { FormDialog } from "@/components/forms";
import { ProportionBar } from "@/components/charts";
import { ProductSchema } from "@/lib/schemas";
import { COST_LABELS } from "@/lib/calc";
import { fmt, cn } from "@/lib/utils";
import { updateProductAction } from "@/server/actions/ops";
import { productFields } from "../view";
import type * as S from "@/db/schema";

type Lot = typeof S.productLots.$inferSelect & {
  machine: string; batchId: string; batchComplete: boolean; sold: number;
  sales: { id: string; orderId: string; buyer: string; status: string; invoice: string; qty: number; unitPrice: number; total: number }[];
  farmers: { farmerId: string; farmer: string; inputKg: number; sharePct: number; estimatedOutput: number }[];
};

export function ProductDetail({ product: p, eco, lots, focus, canWrite }: { product: typeof S.products.$inferSelect; eco: ReturnType<typeof import("@/server/queries/metrics").productEconomics>["rows"][number]; lots: Lot[]; focus?: string; canWrite: boolean }) {
  const [open, setOpen] = React.useState<string | null>(focus ?? lots[0]?.id ?? null);
  const comps = Object.entries(eco.components).filter(([, v]) => (v ?? 0) > 0).map(([k, v]) => ({ label: COST_LABELS[k as keyof typeof COST_LABELS] ?? k, value: v as number }));
  return (
    <>
      <PageHeader eyebrow={<Link href="/products">Products</Link>} title={p.name} tags={<StatusBadge status={p.status} />} description={p.description ?? `${p.category} · ${p.productionMethod ?? "—"}`}
        actions={canWrite && <FormDialog title="Edit product" schema={ProductSchema} action={updateProductAction} trigger={<Button variant="secondary"><Pencil /> Edit</Button>} transform={(v) => ({ ...v, id: p.id })} defaults={{ ...p, expectedYieldPct: p.expectedYieldPct ?? undefined, description: p.description ?? "", productionMethod: p.productionMethod ?? "", machineType: p.machineType ?? "" } as never} fields={productFields.map((f) => ({ ...f }))} />} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Produced" value={eco.produced} hint={`${eco.batches} batches · ${p.unit}`} />
        <Kpi label="In stock" value={eco.stock} hint={`${fmt.inr(eco.stockValue)} at cost`} />
        <Kpi label="Avg cost / unit" value={eco.costPerUnit} format="inr2" hint={`target ${fmt.inr2(p.targetPrice)}`} tone={eco.costPerUnit != null && eco.costPerUnit > p.targetPrice ? "bad" : undefined} />
        <Kpi label="Realised revenue" value={eco.realized} format="inrCompact" hint={`${fmt.inrCompact(eco.confirmed)} confirmed`} />
        <Kpi label="Gross margin" value={eco.marginPct} format="pct" hint={`Gross profit ${fmt.inrCompact(eco.grossProfit)}`} tone={eco.marginPct != null && eco.marginPct < 0 ? "bad" : undefined} />
      </div>
      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Card><CardHeader title="Specification" /><CardBody><KV items={[{ label: "Category", value: p.category }, { label: "Unit", value: p.unit }, { label: "Target price", value: fmt.inr2(p.targetPrice) }, { label: "Expected yield", value: p.expectedYieldPct ? `${p.expectedYieldPct}%` : "—" }, { label: "Machine type", value: p.machineType ?? "—" }, { label: "Method", value: p.productionMethod ?? "—" }]} /></CardBody></Card>
        <Card><CardHeader title="Cost composition" description="All completed batches" /><CardBody>{comps.length ? <ProportionBar items={comps} format={fmt.inr} /> : <p className="text-[13px] text-ink-3">No completed batches yet.</p>}{eco.incompleteBatches > 0 && <p className="mt-3 text-[12px] text-warn">{eco.incompleteBatches} batch(es) have incomplete cost — figures are provisional.</p>}</CardBody></Card>
      </div>
      <Card>
        <CardHeader title="Lot traceability" description="Finished lot → batch → farmers → buyers" icon={<Route />} />
        <CardBody className="space-y-2">
          <SimNote kind="ESTIMATE">Farmer shares are a proportional-input estimate. Mixed material cannot be traced to an individual farmer physically.</SimNote>
          {lots.map((l) => {
            const isOpen = open === l.id;
            return (
              <div key={l.id} className={cn("rounded-xl border", isOpen ? "border-emerald/40" : "border-line")}>
                <button className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left" onClick={() => setOpen(isOpen ? null : l.id)} aria-expanded={isOpen}>
                  <span className="flex items-center gap-3 text-[13px]"><IdCell id={l.id} /><span className="text-ink-3">{fmt.date(l.manufacturedAt)} · {l.machine}</span>{!l.costComplete && <Badge tone="warn">provisional cost</Badge>}</span>
                  <span className="flex items-center gap-4 text-[12.5px]"><span className="num">{fmt.num(l.availableQty)} / {fmt.num(l.manufacturedQty)} {p.unit}</span><span className="num text-ink-3">{fmt.inr2(l.unitCost)}/unit</span><ChevronDown className={cn("size-4 transition", isOpen && "rotate-180")} /></span>
                </button>
                {isOpen && (
                  <div className="grid gap-5 border-t border-line px-4 py-4 lg:grid-cols-3">
                    <div className="space-y-2 text-[12.5px]"><div className="font-medium text-ink-2">Source batch</div><Link href={`/production/${l.batchId}`} className="font-mono underline">{l.batchId}</Link><div className="text-ink-3">Sold {fmt.num(l.sold)} of {fmt.num(l.manufacturedQty)} {p.unit}</div></div>
                    <div className="space-y-1.5 text-[12.5px]"><div className="font-medium text-ink-2">Farmers (estimate)</div>{l.farmers.slice(0, 8).map((f) => <div key={f.farmerId} className="flex justify-between"><Link className="hover:underline" href={`/farmers/${f.farmerId}`}>{f.farmer}</Link><span className="num text-ink-3">{fmt.num(f.sharePct, 1)}%</span></div>)}{l.farmers.length > 8 && <div className="text-ink-3">+{l.farmers.length - 8} more</div>}</div>
                    <div className="space-y-1.5 text-[12.5px]"><div className="font-medium text-ink-2">Sales</div>{l.sales.length === 0 ? <span className="text-ink-3">Not sold yet.</span> : l.sales.map((x) => <Link key={x.id} href={`/sales/${x.orderId}`} className="flex items-center justify-between rounded-lg border border-line px-2.5 py-1.5 hover:bg-surface-2"><span>{x.buyer}<br /><span className="text-ink-3">{fmt.num(x.qty)} @ {fmt.inr2(x.unitPrice)}</span></span><span className="text-right"><b className="num">{fmt.inr(x.total)}</b><br /><StatusBadge status={x.status} /></span></Link>)}</div>
                  </div>
                )}
              </div>
            );
          })}
          {lots.length === 0 && <p className="text-[13px] text-ink-3">No lots yet.</p>}
        </CardBody>
      </Card>
    </>
  );
}
