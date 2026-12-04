import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { can } from "@/lib/rbac";
import { SalesDetail } from "./view";

export default async function SalesOrderPage({ params }: PageProps<"/sales/[id]">) {
  const user = await requirePage("sales:view");
  const { id } = await params;
  const db = getDb();
  const o = db.select().from(s.salesOrders).where(eq(s.salesOrders.id, id)).get();
  if (!o) notFound();
  const buyer = db.select().from(s.buyers).where(eq(s.buyers.id, o.buyerId)).get()!;
  const products = new Map(db.select().from(s.products).all().map((p) => [p.id, p]));
  const items = db.select().from(s.salesOrderItems).where(eq(s.salesOrderItems.salesOrderId, id)).all().map((i) => ({ ...i, product: products.get(i.productId)?.name ?? i.productId, unit: products.get(i.productId)?.unit ?? "", batchId: db.select().from(s.productLots).where(eq(s.productLots.id, i.productLotId)).get()?.batchId ?? null }));
  const payments = db.select().from(s.payments).where(and(eq(s.payments.partyType, "buyer"), eq(s.payments.salesOrderId, id))).all();
  const audits = db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityType, "sales_order"), eq(s.auditLogs.entityId, id))).all().map((a) => ({ id: a.id, action: a.action, actor: a.actor, at: a.at }));
  return <SalesDetail order={o} buyer={buyer} items={items} payments={payments} audits={audits} canWrite={can(user.role, "sales:write")} canFinance={can(user.role, "finance:write")} />;
}
