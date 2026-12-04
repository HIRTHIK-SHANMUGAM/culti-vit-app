import { desc } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { can } from "@/lib/rbac";
import { orderValue } from "@/lib/calc";
import { SalesView } from "./view";

export const metadata = { title: "Buyers & Sales · FibreFlow" };

export default async function SalesPage() {
  const user = await requirePage("sales:view");
  const db = getDb();
  const buyers = db.select().from(s.buyers).all();
  const items = db.select().from(s.salesOrderItems).all();
  const paid = db.select().from(s.payments).all().filter((p) => p.partyType === "buyer" && p.status === "completed");
  const bn = new Map(buyers.map((b) => [b.id, b.organization]));
  const orders = db.select().from(s.salesOrders).orderBy(desc(s.salesOrders.orderDate)).all().map((o) => {
    const its = items.filter((i) => i.salesOrderId === o.id);
    const value = orderValue(its);
    const p = paid.filter((x) => x.salesOrderId === o.id).reduce((a, x) => a + x.amount, 0);
    return { ...o, buyer: bn.get(o.buyerId) ?? o.buyerId, value, paid: p, due: value - p, lines: its.length };
  });
  const buyerRows = buyers.map((b) => { const os = orders.filter((o) => o.buyerId === b.id && o.status !== "cancelled"); return { ...b, orders: os.length, value: os.reduce((a, o) => a + o.value, 0), due: os.filter((o) => o.invoiceStatus === "invoiced").reduce((a, o) => a + o.due, 0) }; });
  const products = new Map(db.select().from(s.products).all().map((p) => [p.id, p]));
  const lots = db.select().from(s.productLots).all().filter((l) => l.availableQty > 0).map((l) => ({ id: l.id, label: `${l.id} · ${products.get(l.productId)?.name ?? ""} · ${Math.round(l.availableQty).toLocaleString("en-IN")} ${products.get(l.productId)?.unit ?? ""} available`, available: l.availableQty, price: products.get(l.productId)?.targetPrice ?? 0, cost: l.unitCost, unit: products.get(l.productId)?.unit ?? "" }));
  return <SalesView orders={orders} buyers={buyerRows} lots={lots} canWrite={can(user.role, "sales:write")} />;
}
