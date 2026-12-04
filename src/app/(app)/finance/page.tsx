import { desc } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { farmerPayables, productEconomics } from "@/server/queries/metrics";
import { can } from "@/lib/rbac";
import { orderValue } from "@/lib/calc";
import { todayISO } from "@/lib/utils";
import { FinanceView } from "./view";

export const metadata = { title: "Finance & Revenue · FibreFlow" };

export default async function FinancePage() {
  const user = await requirePage("finance:view");
  const db = getDb();
  const eco = productEconomics();
  const { perProduct: _p, ...sales } = eco.sales; void _p;
  const payables = farmerPayables().filter((f) => f.supplyCredits > 0 || f.paid > 0 || f.pendingAdjustments !== 0);
  const buyers = new Map(db.select().from(s.buyers).all().map((b) => [b.id, b.organization]));
  const farmers = new Map(db.select({ id: s.farmers.id, n: s.farmers.fullName }).from(s.farmers).all().map((f) => [f.id, f.n]));
  const items = db.select().from(s.salesOrderItems).all();
  const pays = db.select().from(s.payments).orderBy(desc(s.payments.date)).all();
  const receivables = db.select().from(s.salesOrders).all().filter((o) => o.invoiceStatus === "invoiced" && o.status !== "cancelled").map((o) => {
    const value = orderValue(items.filter((i) => i.salesOrderId === o.id));
    const paid = pays.filter((p) => p.salesOrderId === o.id && p.status === "completed").reduce((a, p) => a + p.amount, 0);
    const age = Math.floor((new Date(todayISO()).getTime() - new Date(o.orderDate).getTime()) / 86400000);
    return { id: o.id, buyer: buyers.get(o.buyerId) ?? o.buyerId, invoiceRef: o.invoiceRef ?? "", orderDate: o.orderDate, value, paid, due: value - paid, age };
  }).filter((r) => r.due > 0.5);
  const payments = pays.map((p) => ({ ...p, party: p.partyType === "buyer" ? buyers.get(p.partyId) ?? p.partyId : farmers.get(p.partyId) ?? p.partyId }));
  const expenses = db.select().from(s.expenses).orderBy(desc(s.expenses.date)).all();
  const pendingAdj = db.select().from(s.farmerLedger).all().filter((l) => l.type === "adjustment" && l.status === "pending_approval").map((l) => ({ ...l, farmer: farmers.get(l.farmerId) ?? l.farmerId }));
  const farmerOptions = [...farmers.entries()].map(([value, label]) => ({ value, label }));
  const openOrders = db.select().from(s.salesOrders).all().filter((o) => o.invoiceStatus === "invoiced").map((o) => ({ value: o.id, label: `${o.id} · ${buyers.get(o.buyerId) ?? ""}` }));
  return <FinanceView sales={sales} payables={payables} receivables={receivables} payments={payments} expenses={expenses} pendingAdj={pendingAdj} farmers={farmerOptions} openOrders={openOrders} canWrite={can(user.role, "finance:write")} />;
}
