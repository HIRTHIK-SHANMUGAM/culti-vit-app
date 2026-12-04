import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { allBatchCosts, productEconomics } from "@/server/queries/metrics";
import { attributeOutput } from "@/lib/calc";
import { can } from "@/lib/rbac";
import { ProductDetail } from "./view";

export default async function ProductPage({ params, searchParams }: PageProps<"/products/[id]">) {
  const user = await requirePage("products:view");
  const { id } = await params;
  const sp = await searchParams;
  const db = getDb();
  const p = db.select().from(s.products).where(eq(s.products.id, id)).get();
  if (!p) notFound();
  const eco = productEconomics().rows.find((r) => r.id === id)!;
  const costs = new Map(allBatchCosts().map((c) => [c.batch.id, c.cost]));
  const farmers = new Map(db.select({ id: s.farmers.id, n: s.farmers.fullName }).from(s.farmers).all().map((f) => [f.id, f.n]));
  const buyers = new Map(db.select().from(s.buyers).all().map((b) => [b.id, b.organization]));
  const orders = new Map(db.select().from(s.salesOrders).all().map((o) => [o.id, o]));
  const items = db.select().from(s.salesOrderItems).all();
  const lots = db.select().from(s.productLots).where(eq(s.productLots.productId, id)).all().map((l) => {
    const b = db.select().from(s.productionBatches).where(eq(s.productionBatches.id, l.batchId)).get()!;
    const m = db.select().from(s.machines).where(eq(s.machines.id, b.machineId)).get();
    const inputs = db.select().from(s.batchInputs).where(eq(s.batchInputs.batchId, b.id)).all().map((i) => ({ farmerId: db.select().from(s.inventoryLots).where(eq(s.inventoryLots.id, i.lotId)).get()?.farmerId ?? null, qtyKg: i.qtyKg }));
    const sales = items.filter((i) => i.productLotId === l.id).map((i) => { const o = orders.get(i.salesOrderId)!; return { id: i.id, orderId: o.id, buyer: buyers.get(o.buyerId) ?? "", status: o.status, invoice: o.invoiceStatus, qty: i.qty, unitPrice: i.unitPrice, total: i.lineTotal }; });
    const attr = attributeOutput(inputs, l.manufacturedQty).map((a) => ({ ...a, farmer: farmers.get(a.farmerId) ?? "Unknown" })).sort((x, y) => y.inputKg - x.inputKg);
    return { ...l, machine: m?.name ?? b.machineId, batchId: b.id, batchComplete: costs.get(b.id)?.complete ?? false, sales, farmers: attr, sold: sales.reduce((a, x) => a + x.qty, 0) };
  }).sort((a, b) => (a.manufacturedAt < b.manufacturedAt ? 1 : -1));
  return <ProductDetail product={p} eco={eco} lots={lots} focus={typeof sp.lot === "string" ? sp.lot : undefined} canWrite={can(user.role, "products:write")} />;
}
