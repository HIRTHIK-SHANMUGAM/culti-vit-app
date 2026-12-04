"use client";
import * as React from "react";
import Link from "next/link";
import { Warehouse, Boxes, PackageCheck, Scale, SlidersHorizontal, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { DataTable, IdCell, Kpi, PageHeader, StatusBadge } from "@/components/data";
import { FormDialog } from "@/components/forms";
import { Bars } from "@/components/charts";
import { useTabParam } from "@/components/data/range-filter";
import { LotAdjustSchema } from "@/lib/schemas";
import { fmt, cn } from "@/lib/utils";
import { adjustLotAction } from "@/server/actions/ops";
import type * as S from "@/db/schema";

type Lot = typeof S.inventoryLots.$inferSelect & { material: string; farmerName: string; balanced: boolean };
type PLot = typeof S.productLots.$inferSelect & { product: string; unit: string };

export function InventoryView({ lots, productLots, movements, lowKg, focus, materials, canAdjust }: { lots: Lot[]; productLots: PLot[]; movements: (typeof S.stockMovements.$inferSelect)[]; lowKg: number; focus?: string; materials: { value: string; label: string }[]; canAdjust: boolean }) {
  const [tab, setTab] = useTabParam("raw");
  const [adj, setAdj] = React.useState<Lot | null>(null);
  const byMat = materials.map((m) => {
    const ls = lots.filter((l) => l.materialTypeId === m.value);
    return { material: m.label, available: Math.round(ls.reduce((a, l) => a + l.availableKg, 0)), reserved: Math.round(ls.reduce((a, l) => a + l.reservedKg, 0)), value: ls.reduce((a, l) => a + (l.availableKg + l.reservedKg) * l.unitCost, 0) };
  });
  const unbalanced = lots.filter((l) => !l.balanced);
  return (
    <>
      <PageHeader title="Inventory" description="Raw material lots received from collections and finished product lots from production. Every movement is recorded; manual adjustments require a reason and are audited." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Raw available" value={lots.reduce((a, l) => a + l.availableKg, 0)} format="t" icon={<Warehouse />} hint={`${lots.filter((l) => l.availableKg > 0).length} open lots`} />
        <Kpi label="Reserved for batches" value={lots.reduce((a, l) => a + l.reservedKg, 0)} format="t" icon={<Boxes />} tone="info" />
        <Kpi label="Raw stock value" value={byMat.reduce((a, m) => a + m.value, 0)} format="inrCompact" icon={<Scale />} hint="At procurement rate" />
        <Kpi label="Finished goods lots" value={productLots.filter((l) => l.availableQty > 0).length} icon={<PackageCheck />} hint={fmt.inrCompact(productLots.reduce((a, l) => a + l.availableQty * l.unitCost, 0)) + " at cost"} />
      </div>
      <div className="mb-5 grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader title="Stock by material" description="Available vs reserved (kg)" icon={<Warehouse />} />
          <CardBody><Bars data={byMat} xKey="material" stacked layout="vertical" height={210} format={(n) => fmt.kg(n)} series={[{ key: "available", label: "Available", color: "#0f9f6e" }, { key: "reserved", label: "Reserved", color: "#257de0" }]} xLabel="Material" /></CardBody>
        </Card>
        <Card>
          <CardHeader title="Stock checks" icon={<CheckCircle2 />} />
          <CardBody className="space-y-2.5 text-[12.5px]">
            <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2"><span>Lot balance (received + adjusted = available + reserved + consumed)</span>{unbalanced.length ? <Badge tone="bad">{unbalanced.length} lots off</Badge> : <Badge tone="ok">All balanced</Badge>}</div>
            {byMat.filter((m) => m.available < lowKg).map((m) => <div key={m.material} className="flex items-center justify-between rounded-lg border border-warn/30 bg-warn-bg px-3 py-2 text-warn"><span className="flex items-center gap-1.5"><AlertTriangle className="size-3.5" />Low stock: {m.material}</span><span className="num">{fmt.kg(m.available)} &lt; {fmt.kg(lowKg)}</span></div>)}
            <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2"><span>Negative stock</span><Badge tone="ok">None — enforced by server</Badge></div>
          </CardBody>
        </Card>
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList><TabsTrigger value="raw" count={lots.length}>Raw material lots</TabsTrigger><TabsTrigger value="products" count={productLots.length}>Finished goods</TabsTrigger><TabsTrigger value="moves" count={movements.length}>Stock movements</TabsTrigger></TabsList>
        <TabsContent value="raw">
          <DataTable rows={lots} rowKey={(r) => r.id} exportName="raw-lots" initialSort={{ key: "receivedAt", dir: "desc" }} searchKeys={["id", "material", "farmerName", "orderId", "collectionId"]}
            filters={[{ key: "m", label: "Material", options: materials, get: (r) => r.materialTypeId }, { key: "s", label: "Status", options: ["available", "reserved", "depleted", "quarantined"].map((v) => ({ value: v, label: fmt.label(v) })), get: (r) => r.status }]}
            columns={[
              { key: "id", header: "Lot", cell: (r) => <span className={cn(r.id === focus && "rounded bg-emerald-soft px-1 ring-1 ring-emerald")}><IdCell id={r.id} /></span> },
              { key: "material", header: "Material" }, { key: "farmerName", header: "Source farmer", cell: (r) => r.farmerId ? <Link href={`/farmers/${r.farmerId}`} className="hover:underline">{r.farmerName}</Link> : "—" },
              { key: "collectionId", header: "Collection", cell: (r) => r.collectionId ? <IdCell id={r.collectionId} href={`/collections/${r.collectionId}`} /> : "—", hideOnMobile: true },
              { key: "receivedAt", header: "Received", cell: (r) => fmt.date(r.receivedAt) }, { key: "receivedKg", header: "Received", align: "right", cell: (r) => fmt.kg(r.receivedKg) },
              { key: "availableKg", header: "Available", align: "right", cell: (r) => <b className="text-ink">{fmt.kg(r.availableKg)}</b> }, { key: "reservedKg", header: "Reserved", align: "right", cell: (r) => fmt.kg(r.reservedKg) },
              { key: "consumedKg", header: "Consumed", align: "right", cell: (r) => fmt.kg(r.consumedKg), hideOnMobile: true }, { key: "adjustedKg", header: "Adjusted", align: "right", cell: (r) => r.adjustedKg ? <span className="text-warn">{r.adjustedKg > 0 ? "+" : ""}{fmt.kg(r.adjustedKg)}</span> : "—", hideOnMobile: true },
              { key: "unitCost", header: "₹/kg", align: "right", cell: (r) => r.unitCost.toFixed(2) }, { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
              { key: "act", header: "", sortable: false, csv: false, cell: (r) => canAdjust ? <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setAdj(r); }}><SlidersHorizontal /> Adjust</Button> : null },
            ]} />
        </TabsContent>
        <TabsContent value="products">
          <DataTable rows={productLots} rowKey={(r) => r.id} exportName="product-lots" initialSort={{ key: "manufacturedAt", dir: "desc" }} searchKeys={["id", "product", "batchId"]}
            columns={[
              { key: "id", header: "Product lot", cell: (r) => <IdCell id={r.id} href={`/products/${r.productId}?lot=${r.id}`} /> }, { key: "product", header: "Product" },
              { key: "batchId", header: "Batch", cell: (r) => <IdCell id={r.batchId} href={`/production/${r.batchId}`} /> }, { key: "manufacturedAt", header: "Made", cell: (r) => fmt.date(r.manufacturedAt) },
              { key: "manufacturedQty", header: "Made", align: "right", cell: (r) => `${fmt.num(r.manufacturedQty)} ${r.unit}` }, { key: "availableQty", header: "Available", align: "right", cell: (r) => <b className="text-ink">{fmt.num(r.availableQty)} {r.unit}</b> },
              { key: "unitCost", header: "Unit cost", align: "right", cell: (r) => fmt.inr2(r.unitCost) }, { key: "costComplete", header: "Costing", value: (r) => (r.costComplete ? "Complete" : "Incomplete"), cell: (r) => r.costComplete ? <Badge tone="ok">Complete</Badge> : <Badge tone="warn">Incomplete</Badge> },
            ]} />
        </TabsContent>
        <TabsContent value="moves">
          <DataTable rows={movements} rowKey={(r) => r.id} exportName="stock-movements" searchKeys={["lotId", "type", "refId", "reason", "actor"]}
            filters={[{ key: "t", label: "Type", options: ["receipt", "reserve", "release", "consume", "adjust", "production", "sale"].map((v) => ({ value: v, label: fmt.label(v) })), get: (r) => r.type }, { key: "l", label: "Lot type", options: [{ value: "raw", label: "Raw" }, { value: "product", label: "Product" }], get: (r) => r.lotType }]}
            columns={[
              { key: "at", header: "When", cell: (r) => fmt.dateTime(r.at) }, { key: "lotId", header: "Lot", cell: (r) => <IdCell id={r.lotId} /> }, { key: "type", header: "Movement", cell: (r) => <Badge tone={r.type === "adjust" ? "warn" : r.qty > 0 ? "ok" : "neutral"}>{fmt.label(r.type)}</Badge> },
              { key: "qty", header: "Qty", align: "right", cell: (r) => <span className={r.qty < 0 ? "text-ink-2" : "text-ok"}>{r.qty > 0 ? "+" : ""}{fmt.num(r.qty, 1)}</span> },
              { key: "refId", header: "Reference", value: (r) => r.refId ?? "—" }, { key: "reason", header: "Reason", cell: (r) => <span className="line-clamp-1 max-w-64">{r.reason ?? "—"}</span> }, { key: "actor", header: "By" },
            ]} />
        </TabsContent>
      </Tabs>
      {adj && (
        <FormDialog open onOpenChange={(v) => !v && setAdj(null)} title={`Adjust lot ${adj.id}`} description={`${adj.material} · available ${fmt.kg(adj.availableKg)}. Use a negative number to write stock off.`} schema={LotAdjustSchema} action={adjustLotAction}
          defaults={{ lotId: adj.id }} confirmNote="Adjustments larger than 5% of the lot raise an inventory exception for review."
          fields={[{ name: "deltaKg", label: "Adjustment (kg, ±)", type: "number", required: true }, { name: "reason", label: "Reason", type: "textarea", required: true, placeholder: "e.g. Moisture loss after re-weighing at plant weighbridge" }]} onDone={() => setAdj(null)} />
      )}
    </>
  );
}
