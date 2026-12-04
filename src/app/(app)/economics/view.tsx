"use client";
import Link from "next/link";
import { AlertTriangle, BadgePercent, Coins, Receipt, TrendingUp } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, InfoTip } from "@/components/ui";
import { DataTable, IdCell, Kpi } from "@/components/data";
import { Bars } from "@/components/charts";
import { COST_LABELS } from "@/lib/calc";
import { fmt } from "@/lib/utils";
import type { productEconomics } from "@/server/queries/metrics";

type Rows = ReturnType<typeof productEconomics>["rows"];
export function EconomicsView({ rows, sales }: { rows: Rows; sales: { confirmed: number; invoiced: number; realized: number; outstanding: number; cogsRealized: number; grossProfit: number; grossMarginPct: number | null } }) {
  const active = rows.filter((r) => r.produced > 0 || r.sold > 0);
  // Palette holds six validated hues: fold the three overhead components into one series.
  const groups: { key: string; label: string; from: (keyof typeof COST_LABELS)[] }[] = [
    { key: "rawMaterial", label: COST_LABELS.rawMaterial, from: ["rawMaterial"] }, { key: "transport", label: COST_LABELS.transport, from: ["transport"] }, { key: "labour", label: COST_LABELS.labour, from: ["labour"] },
    { key: "electricity", label: COST_LABELS.electricity, from: ["electricity"] }, { key: "consumables", label: COST_LABELS.consumables, from: ["consumables"] }, { key: "overhead", label: "Machinery, maintenance & other", from: ["maintenance", "depreciation", "other"] },
  ];
  const stack = active.filter((r) => r.produced > 0).map((r) => ({ name: r.name.replace(/ \(.*\)/, ""), ...Object.fromEntries(groups.map((g) => [g.key, r.produced ? Math.round((g.from.reduce((a, k) => a + (r.components[k] ?? 0), 0) / r.produced) * 100) / 100 : 0])) }));
  const incomplete = rows.reduce((a, r) => a + r.incompleteBatches, 0);
  return (
    <>
      {incomplete > 0 && <div className="mb-5 flex items-start gap-3 rounded-xl border border-warn/30 bg-warn-bg px-4 py-3 text-[12.5px] text-warn"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><div><b>{incomplete} batch(es) have incomplete cost data.</b> Their product cost, margin and profit are provisional until labour / electricity are recorded.</div></div>}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Confirmed revenue" value={sales.confirmed} format="inrCompact" icon={<Receipt />} hint="Orders confirmed or later" />
        <Kpi label="Invoiced revenue" value={sales.invoiced} format="inrCompact" icon={<Receipt />} hint="Invoices issued" />
        <Kpi label="Realised revenue" value={sales.realized} format="inrCompact" icon={<Coins />} hint="Payments received" />
        <Kpi label="Gross profit" value={sales.grossProfit} format="inrCompact" icon={<TrendingUp />} hint="Realised revenue − matching COGS" tone={sales.grossProfit < 0 ? "bad" : undefined} />
        <Kpi label="Gross margin" value={sales.grossMarginPct} format="pct" icon={<BadgePercent />} hint={`Outstanding ${fmt.inrCompact(sales.outstanding)}`} />
      </div>
      <div className="mb-5 grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2"><CardHeader title="Cost per unit by component" description="Σ component cost ÷ units produced, per product" action={<InfoTip content="Units differ between products, so compare shapes rather than absolute heights." />} />
          <CardBody>{stack.length ? <Bars data={stack} xKey="name" stacked height={280} format={(n) => fmt.inr2(n)} series={groups.map((g) => ({ key: g.key, label: g.label }))} /> : <p className="text-[13px] text-ink-3">No completed batches in this period.</p>}</CardBody></Card>
        <Card><CardHeader title="How figures are calculated" /><CardBody className="space-y-2 text-[12.5px] leading-relaxed text-ink-2">
          <p><b>Production cost</b> = raw material + transport + labour + electricity + consumables + maintenance allocation + depreciation allocation + other.</p>
          <p><b>Cost per unit</b> = production cost ÷ output quantity.</p>
          <p><b>Gross profit</b> = realised revenue − COGS of the units those payments cover. <b>Margin</b> = gross profit ÷ realised revenue.</p>
          <p>Confirmed, invoiced and realised revenue are never mixed.</p></CardBody></Card>
      </div>
      <DataTable rows={active} rowKey={(r) => r.id} exportName="product-economics" rowHref={(r) => `/products/${r.id}`} pageSize={20}
        columns={[{ key: "id", header: "ID", cell: (r) => <IdCell id={r.id} /> }, { key: "name", header: "Product", cell: (r) => <span className="font-medium">{r.name}</span> }, { key: "produced", header: "Produced", align: "right", cell: (r) => `${fmt.num(r.produced)} ${r.unit}` },
          { key: "productionCost", header: "Prod. cost", align: "right", cell: (r) => fmt.inr(r.productionCost) }, { key: "costPerUnit", header: "Cost / unit", align: "right", cell: (r) => (r.costPerUnit == null ? "—" : <>{fmt.inr2(r.costPerUnit)}{r.incompleteBatches > 0 && <Badge tone="warn" className="ml-1">prov.</Badge>}</>) },
          { key: "avgPrice", header: "Avg price", align: "right", cell: (r) => (r.avgPrice == null ? "—" : fmt.inr2(r.avgPrice)) }, { key: "confirmed", header: "Confirmed", align: "right", cell: (r) => fmt.inr(r.confirmed) }, { key: "invoiced", header: "Invoiced", align: "right", cell: (r) => fmt.inr(r.invoiced) }, { key: "realized", header: "Realised", align: "right", cell: (r) => fmt.inr(r.realized) },
          { key: "grossProfit", header: "Gross profit", align: "right", cell: (r) => <span className={r.grossProfit < 0 ? "text-bad" : ""}>{fmt.inr(r.grossProfit)}</span> }, { key: "marginPct", header: "Margin", align: "right", cell: (r) => (r.marginPct == null ? "—" : `${r.marginPct}%`) }]} />
      <p className="mt-3 text-[11.5px] text-ink-3">Revenue is attributed to products from sales order lines. Farmer-level attribution is available per lot under <Link className="underline" href="/products">Products</Link> and is a proportional estimate.</p>
    </>
  );
}
