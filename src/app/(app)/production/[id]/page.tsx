import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { computeBatchCost } from "@/server/services/production";
import { attributeOutput } from "@/lib/calc";
import { can } from "@/lib/rbac";
import { BatchDetail } from "./view";

export default async function BatchPage({ params }: PageProps<"/production/[id]">) {
  const user = await requirePage("production:view");
  const { id } = await params;
  const db = getDb();
  const b = db.select().from(s.productionBatches).where(eq(s.productionBatches.id, id)).get();
  if (!b) notFound();
  const machine = db.select().from(s.machines).where(eq(s.machines.id, b.machineId)).get()!;
  const operator = db.select().from(s.operators).where(eq(s.operators.id, b.operatorId)).get();
  const product = db.select().from(s.products).where(eq(s.products.id, b.productId)).get()!;
  const mats = new Map(db.select().from(s.materialTypes).all().map((m) => [m.id, m.name]));
  const farmers = new Map(db.select().from(s.farmers).all().map((f) => [f.id, f]));
  const inputs = db.select().from(s.batchInputs).where(eq(s.batchInputs.batchId, id)).all().map((i) => {
    const lot = db.select().from(s.inventoryLots).where(eq(s.inventoryLots.id, i.lotId)).get()!;
    return { ...i, material: mats.get(lot.materialTypeId) ?? "", farmerId: lot.farmerId, farmer: lot.farmerId ? farmers.get(lot.farmerId)?.fullName ?? lot.farmerId : "Unknown", collectionId: lot.collectionId, orderId: lot.orderId };
  });
  const cost = computeBatchCost(db, id);
  const attribution = b.outputQty ? attributeOutput(inputs.map((i) => ({ farmerId: i.farmerId, qtyKg: i.qtyKg })), b.outputQty).map((a) => ({ ...a, farmer: farmers.get(a.farmerId)?.fullName ?? "Unknown", village: farmers.get(a.farmerId)?.village ?? "" })).sort((x, y) => y.inputKg - x.inputKg) : [];
  const lot = db.select().from(s.productLots).where(eq(s.productLots.batchId, id)).get() ?? null;
  const sold = lot ? db.select().from(s.salesOrderItems).where(eq(s.salesOrderItems.productLotId, lot.id)).all().map((i) => {
    const o = db.select().from(s.salesOrders).where(eq(s.salesOrders.id, i.salesOrderId)).get()!;
    return { ...i, orderStatus: o.status, buyerId: o.buyerId };
  }) : [];
  const buyers = new Map(db.select().from(s.buyers).all().map((x) => [x.id, x.organization]));
  const exceptions = db.select().from(s.exceptions).where(and(eq(s.exceptions.relatedType, "production_batch"), eq(s.exceptions.relatedId, id))).orderBy(desc(s.exceptions.createdAt)).all();
  const audits = db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityType, "production_batch"), eq(s.auditLogs.entityId, id))).orderBy(desc(s.auditLogs.at)).all();
  return (
    <BatchDetail
      batch={b} machine={{ id: machine.id, name: machine.name }} operator={operator?.name ?? b.operatorId} product={product} cost={cost} inputs={inputs} attribution={attribution}
      lot={lot} sold={sold.map((x) => ({ ...x, buyer: buyers.get(x.buyerId) ?? x.buyerId }))} exceptions={exceptions} audits={audits.map((a) => ({ id: a.id, action: a.action, actor: a.actor, at: a.at, reason: a.note }))}
      canWrite={can(user.role, "production:write")} canCosts={can(user.role, "production:write") || can(user.role, "finance:write")}
    />
  );
}
