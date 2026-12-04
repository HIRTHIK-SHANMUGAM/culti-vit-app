import "server-only";
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { computeBatchCost, evaluateMaintenanceRules } from "@/server/services/production";
import { farmerPayable, margin, salesSummary, sum, r2, type CostComponentKey } from "@/lib/calc";
import { addDays, todayISO } from "@/lib/utils";

export type RangeKey = "7d" | "30d" | "90d" | "365d";
export const RANGES: { value: RangeKey; label: string; days: number }[] = [
  { value: "7d", label: "7 days", days: 7 },
  { value: "30d", label: "30 days", days: 30 },
  { value: "90d", label: "90 days", days: 90 },
  { value: "365d", label: "12 months", days: 365 },
];
export function parseRange(v: string | string[] | undefined): { key: RangeKey; from: string; to: string; days: number } {
  const r = RANGES.find((x) => x.value === v) ?? RANGES[1];
  const to = todayISO();
  return { key: r.value, from: addDays(to, -r.days + 1), to, days: r.days };
}

/** Bucket ISO dates into day/week/month labels depending on range length. */
export function bucketer(days: number) {
  if (days <= 14) return (iso: string) => iso.slice(0, 10);
  if (days <= 120) return (iso: string) => { const d = new Date(iso.slice(0, 10) + "T00:00:00Z"); const dow = (d.getUTCDay() + 6) % 7; return addDays(iso.slice(0, 10), -dow); };
  return (iso: string) => iso.slice(0, 7);
}
export function buckets(from: string, to: string, days: number) {
  const b = bucketer(days);
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) { const k = b(d); if (out[out.length - 1] !== k) out.push(k); }
  return out;
}

export const inRange = (iso: string | null | undefined, from: string, to: string) => !!iso && iso.slice(0, 10) >= from && iso.slice(0, 10) <= to;

/** All batch cost summaries (memo per request). */
export function allBatchCosts() {
  const db = getDb();
  const bs = db.select().from(s.productionBatches).where(eq(s.productionBatches.status, "completed")).all();
  return bs.map((b) => ({ batch: b, cost: computeBatchCost(db, b.id) }));
}

export function productEconomics(range?: { from: string; to: string }) {
  const db = getDb();
  const products = db.select().from(s.products).all();
  const orders = db.select().from(s.salesOrders).all().filter((o) => !range || inRange(o.orderDate, range.from, range.to));
  const items = db.select().from(s.salesOrderItems).all();
  const payments = db.select().from(s.payments).where(eq(s.payments.partyType, "buyer")).all();
  const sales = salesSummary(orders, items, payments);
  const costs = allBatchCosts().filter((c) => !range || inRange(c.batch.endAt, range.from, range.to));
  const lots = db.select().from(s.productLots).all();
  return {
    sales,
    rows: products.map((p) => {
      const bc = costs.filter((c) => c.batch.productId === p.id);
      const produced = sum(bc, (c) => c.batch.outputQty ?? 0);
      const prodCost = sum(bc, (c) => c.cost.total);
      const comp: Partial<Record<CostComponentKey, number>> = {};
      for (const c of bc) for (const k of c.cost.components) comp[k.key] = (comp[k.key] ?? 0) + (k.amount ?? 0);
      const ps = sales.perProduct.get(p.id);
      const inv = lots.filter((l) => l.productId === p.id);
      const incomplete = bc.filter((c) => !c.cost.complete).length;
      const gp = (ps?.realized ?? 0) - (ps?.cogsRealized ?? 0);
      return {
        id: p.id, name: p.name, unit: p.unit, status: p.status, category: p.category, targetPrice: p.targetPrice,
        produced: r2(produced), batches: bc.length, productionCost: r2(prodCost), costPerUnit: produced ? r2(prodCost / produced) : null,
        components: comp, incompleteBatches: incomplete,
        sold: r2(ps?.qtySold ?? 0), confirmed: r2(ps?.confirmed ?? 0), invoiced: r2(ps?.invoiced ?? 0), realized: r2(ps?.realized ?? 0),
        cogs: r2(ps?.cogs ?? 0), cogsRealized: r2(ps?.cogsRealized ?? 0), grossProfit: r2(gp), marginPct: margin(gp, ps?.realized ?? 0),
        avgPrice: ps && ps.qtySold ? r2(ps.confirmed / ps.qtySold) : null,
        stock: r2(sum(inv, (l) => l.availableQty)), stockValue: r2(sum(inv, (l) => l.availableQty * l.unitCost)),
      };
    }),
  };
}

export function farmerPayables() {
  const db = getDb();
  const ledger = db.select().from(s.farmerLedger).all();
  const farmers = db.select({ id: s.farmers.id, fullName: s.farmers.fullName, village: s.farmers.village, phone: s.farmers.phone }).from(s.farmers).all();
  return farmers.map((f) => {
    const e = ledger.filter((l) => l.farmerId === f.id);
    const p = farmerPayable(e);
    const unpaidCredits = e.filter((l) => l.type === "supply_credit" && l.status === "approved").sort((a, b) => (a.date < b.date ? -1 : 1));
    // oldest outstanding credit date (FIFO against payments)
    let paid = p.paid; let oldest: string | null = null;
    for (const c of unpaidCredits) { if (paid >= c.amount) { paid -= c.amount; continue; } oldest = c.date; break; }
    return { ...f, ...p, oldestUnpaid: p.pending > 0.5 ? oldest : null, lastSupply: unpaidCredits.at(-1)?.date ?? null };
  });
}

export function dashboardData(range: { from: string; to: string; days: number }) {
  const db = getDb();
  const today = todayISO();
  const farmers = db.select().from(s.farmers).all();
  const parcels = db.select().from(s.landParcels).all();
  const orders = db.select().from(s.procurementOrders).all();
  const allocs = db.select().from(s.orderAllocations).all();
  const cols = db.select().from(s.collectionRecords).all();
  const lots = db.select().from(s.inventoryLots).all();
  const machines = db.select().from(s.machines).all();
  const shifts = db.select().from(s.machineShifts).all();
  const plots = db.select().from(s.productLots).all();
  const batches = db.select().from(s.productionBatches).all();
  const products = db.select().from(s.products).all();
  const exceptions = db.select().from(s.exceptions).all();
  const approvals = db.select().from(s.approvals).where(eq(s.approvals.status, "pending")).all();
  const materials = db.select().from(s.materialTypes).all();
  const econ = productEconomics(range);
  const payables = farmerPayables();
  const bk = bucketer(range.days);
  const keys = buckets(range.from, range.to, range.days);
  const r = (iso: string | null | undefined) => inRange(iso, range.from, range.to);

  const activeBatchesCost = allBatchCosts().filter((c) => r(c.batch.endAt));
  const productionCost = sum(activeBatchesCost, (c) => c.cost.total);

  // Series
  const procSeries = keys.map((k) => ({ k, ordered: 0, collected: 0 }));
  const idx = new Map(keys.map((k, i) => [k, i]));
  for (const o of orders) if (r(o.orderDate) && o.status !== "cancelled") { const i = idx.get(bk(o.orderDate)); if (i != null) procSeries[i].ordered += o.requiredQtyKg; }
  for (const c of cols) if (r(c.completedAt)) { const i = idx.get(bk(c.completedAt)); if (i != null) procSeries[i].collected += c.acceptedKg; }

  const prodSeries = keys.map((k) => ({ k, ...Object.fromEntries(products.map((p) => [p.id, 0])) })) as Record<string, number | string>[];
  for (const b of batches) if (b.status === "completed" && r(b.endAt)) { const i = idx.get(bk(b.endAt!)); if (i != null) prodSeries[i][b.productId] = (prodSeries[i][b.productId] as number) + (b.outputQty ?? 0); }

  const salesOrders = db.select().from(s.salesOrders).all();
  const items = db.select().from(s.salesOrderItems).all();
  const pays = db.select().from(s.payments).all();
  const revSeries = keys.map((k) => ({ k, confirmed: 0, realized: 0 }));
  for (const o of salesOrders) if (["confirmed", "dispatched", "delivered"].includes(o.status) && r(o.orderDate)) { const i = idx.get(bk(o.orderDate)); if (i != null) revSeries[i].confirmed += sum(items.filter((x) => x.salesOrderId === o.id), (x) => x.lineTotal); }
  for (const p of pays) if (p.partyType === "buyer" && p.status === "completed" && p.salesOrderId && r(p.date)) { const i = idx.get(bk(p.date)); if (i != null) revSeries[i].realized += p.amount; }

  // Inventory level trend (raw): reconstruct from movements
  const moves = db.select().from(s.stockMovements).where(eq(s.stockMovements.lotType, "raw")).all().sort((a, b) => (a.at < b.at ? -1 : 1));
  const invSeries = keys.map((k) => ({ k, stock: 0 }));
  let level = 0, mi = 0;
  for (let i = 0; i < keys.length; i++) {
    const end = i + 1 < keys.length ? keys[i + 1] : "9999";
    while (mi < moves.length && moves[mi].at.slice(0, 10) < end) {
      const m = moves[mi++]; if (["receipt", "consume", "adjust"].includes(m.type)) level += m.qty;
    }
    invSeries[i].stock = Math.max(0, Math.round(level));
  }

  // Machine utilisation (batch hours / available hours in range)
  const hoursIn = (b: typeof batches[number]) => b.endAt ? (new Date(b.endAt).getTime() - new Date(b.startAt).getTime()) / 3.6e6 : 0;
  const util = machines.map((m) => {
    const h = sum(batches.filter((b) => b.machineId === m.id && b.status === "completed" && r(b.endAt)), hoursIn);
    return { name: m.name, hours: r2(h), utilisation: r2(Math.min(100, (h / (range.days * 16)) * 100)) };
  });

  // Supply by village
  const fv = new Map(farmers.map((f) => [f.id, f.village]));
  const village = new Map<string, number>();
  for (const c of cols) if (r(c.completedAt)) village.set(fv.get(c.farmerId) ?? "Unknown", (village.get(fv.get(c.farmerId) ?? "Unknown") ?? 0) + c.acceptedKg);

  // Cost breakdown
  const comp = new Map<string, number>();
  for (const c of activeBatchesCost) for (const k of c.cost.components) comp.set(k.label, (comp.get(k.label) ?? 0) + (k.amount ?? 0));

  const openEx = exceptions.filter((e) => ["open", "acknowledged", "in_progress", "waiting"].includes(e.status));
  const findings = evaluateMaintenanceRules(db, today);
  const lowSpares = db.select().from(s.spareParts).all().filter((p) => p.qty <= p.reorderLevel);
  const overdue = payables.filter((p) => p.oldestUnpaid && p.oldestUnpaid < addDays(today, -30));

  const events = db.select().from(s.events).orderBy(desc(s.events.at)).limit(18).all();
  const agentActs = db.select().from(s.agentActivities).orderBy(desc(s.agentActivities.startedAt)).limit(6).all();

  return {
    kpi: {
      farmers: farmers.length,
      activeFarmers: farmers.filter((f) => f.accountStatus === "active").length,
      landAcres: r2(sum(parcels, (p) => p.registryAreaAcres ?? p.declaredAreaAcres ?? 0)),
      verifiedAcres: r2(sum(parcels.filter((p) => p.verificationStatus === "admin_verified"), (p) => p.registryAreaAcres ?? p.declaredAreaAcres ?? 0)),
      ordered: sum(orders.filter((o) => r(o.orderDate) && o.status !== "cancelled"), (o) => o.requiredQtyKg),
      openOrders: orders.filter((o) => !["completed", "cancelled"].includes(o.status)).length,
      collected: sum(cols.filter((c) => r(c.completedAt)), (c) => c.acceptedKg),
      rawStock: sum(lots, (l) => l.availableKg),
      reserved: sum(lots, (l) => l.reservedKg),
      machinesRunning: machines.filter((m) => m.status === "running").length,
      machinesTotal: machines.length,
      productStockValue: r2(sum(plots, (l) => l.availableQty * l.unitCost)),
      productStockUnits: plots.filter((l) => l.availableQty > 0).length,
      sold: sum(econ.rows, (x) => x.sold),
      confirmed: econ.sales.confirmed, invoiced: econ.sales.invoiced, realized: econ.sales.realized, outstanding: econ.sales.outstanding,
      payablesPending: r2(sum(payables, (p) => p.pending)),
      overduePayables: overdue.length,
      productionCost: r2(productionCost),
      grossProfit: econ.sales.grossProfit, grossMarginPct: econ.sales.grossMarginPct,
      openExceptions: openEx.length, criticalExceptions: openEx.filter((e) => e.severity === "critical" || e.severity === "high").length,
      pendingApprovals: approvals.length,
      shiftsToday: shifts.filter((x) => x.date === today).length,
      incompleteCostBatches: activeBatchesCost.filter((c) => !c.cost.complete).length,
    },
    series: {
      procurement: procSeries.map((x) => ({ ...x, ordered: Math.round(x.ordered), collected: Math.round(x.collected) })),
      production: prodSeries,
      productKeys: products.filter((p) => prodSeries.some((x) => (x[p.id] as number) > 0)).map((p) => ({ key: p.id, label: `${p.name} (${p.unit})` })),
      revenue: revSeries.map((x) => ({ ...x, confirmed: Math.round(x.confirmed), realized: Math.round(x.realized) })),
      inventory: invSeries,
      utilisation: util,
      village: [...village.entries()].map(([name, kg]) => ({ name, kg: Math.round(kg) })).sort((a, b) => b.kg - a.kg),
      costs: [...comp.entries()].map(([label, value]) => ({ label, value: Math.round(value) })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value),
      profitability: econ.rows.filter((x) => x.realized > 0).map((x) => ({ name: x.name, revenue: Math.round(x.realized), cogs: Math.round(x.cogsRealized), margin: x.marginPct })),
      materials: materials.map((m) => ({ name: m.name, kg: Math.round(sum(lots.filter((l) => l.materialTypeId === m.id), (l) => l.availableKg)) })).filter((x) => x.kg > 0),
    },
    alerts: [
      ...openEx.filter((e) => e.severity === "critical" || e.severity === "high").slice(0, 5).map((e) => ({ id: e.id, title: e.title, detail: e.description, tone: "bad" as const, href: `/exceptions/${e.id}`, kind: "Exception" })),
      ...findings.slice(0, 4).map((f) => ({ id: f.ruleKey, title: `${f.machineName}: ${f.detail}`, detail: f.rule, tone: f.severity === "high" ? ("bad" as const) : ("warn" as const), href: `/machines/${f.machineId}`, kind: "Maintenance rule" })),
      ...lowSpares.map((p) => ({ id: p.id, title: `Low spare stock: ${p.name}`, detail: `${p.qty} on hand · reorder at ${p.reorderLevel}`, tone: "warn" as const, href: "/maintenance?tab=spares", kind: "Spares" })),
      ...overdue.slice(0, 3).map((p) => ({ id: "pay" + p.id, title: `Farmer payment overdue: ${p.fullName}`, detail: `₹${Math.round(p.pending).toLocaleString("en-IN")} pending since ${p.oldestUnpaid}`, tone: "warn" as const, href: `/farmers/${p.id}?tab=finance`, kind: "Finance" })),
    ],
    events, agentActs,
    pendingApprovals: approvals.slice(0, 5),
    recentOrders: db.select().from(s.procurementOrders).where(and(gte(s.procurementOrders.orderDate, addDays(today, -60)), inArray(s.procurementOrders.status, ["awaiting_approval", "sent_to_farmer", "accepted", "scheduled", "collected"]))).orderBy(desc(s.procurementOrders.orderDate)).limit(6).all(),
  };
}
