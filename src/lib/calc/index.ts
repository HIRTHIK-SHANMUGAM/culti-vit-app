/**
 * FibreFlow shared business calculations.
 *
 * EVERY page, report, agent and test uses these functions so that a figure shown in
 * one place always equals the same figure shown anywhere else. They are pure (no I/O).
 */

export const r2 = (n: number) => Math.round(n * 100) / 100;
export const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + (f(x) || 0), 0);

// ───────────────────────── Farmer payables ─────────────────────────
export interface LedgerLike {
  type: string; // supply_credit | adjustment | payment
  direction: string; // credit | debit
  amount: number;
  status: string; // approved | pending_approval | rejected
}

/** Supply value for one collection: accepted quantity × agreed contract rate. */
export function supplyValue(acceptedKg: number, agreedRate: number) {
  return r2(acceptedKg * agreedRate);
}

/**
 * Farmer payable = Σ(accepted qty × agreed rate) + approved adjustments − payments made.
 * Pending (unapproved) adjustments are reported separately and never included.
 */
export function farmerPayable(entries: LedgerLike[]) {
  const approved = entries.filter((e) => e.status === "approved");
  const supplyCredits = sum(approved.filter((e) => e.type === "supply_credit"), (e) => e.amount);
  const adjustments = sum(
    approved.filter((e) => e.type === "adjustment"),
    (e) => (e.direction === "debit" ? -e.amount : e.amount),
  );
  const paid = sum(approved.filter((e) => e.type === "payment"), (e) => e.amount);
  const pendingAdjustments = sum(
    entries.filter((e) => e.type === "adjustment" && e.status === "pending_approval"),
    (e) => (e.direction === "debit" ? -e.amount : e.amount),
  );
  const totalPayable = r2(supplyCredits + adjustments);
  return {
    supplyCredits: r2(supplyCredits),
    adjustments: r2(adjustments),
    totalPayable,
    paid: r2(paid),
    pending: r2(totalPayable - paid),
    pendingAdjustments: r2(pendingAdjustments),
  };
}

// ───────────────────────── Machinery cost allocation ───────────────
export interface MachineCostLike {
  acquisitionCost: number;
  installationCost: number;
  salvageValue: number;
  usefulLifeHours: number;
}

/**
 * Straight-line depreciation by operating hours.
 * (acquisition + installation − salvage) ÷ useful life hours.
 * Asset acquisition is tracked separately; only this hourly allocation enters product cost.
 */
export function depreciationPerHour(m: MachineCostLike) {
  if (!m.usefulLifeHours) return 0;
  return (m.acquisitionCost + m.installationCost - m.salvageValue) / m.usefulLifeHours;
}

/** Maintenance allocation rate = completed maintenance & repair cost ÷ machine operating hours. */
export function maintenanceRatePerHour(totalMaintenanceCost: number, operatingHours: number) {
  if (!operatingHours) return 0;
  return totalMaintenanceCost / operatingHours;
}

// ───────────────────────── Production batch costing ────────────────
export interface BatchCostInput {
  inputs: { qtyKg: number; unitCost: number }[];
  transportCost: number | null;
  labourCost: number | null;
  electricityCost: number | null;
  consumablesCost: number | null;
  otherCost: number | null;
  durationHours: number;
  outputQty: number | null;
  depreciationPerHour: number;
  maintenancePerHour: number;
}

export type CostComponentKey =
  | "rawMaterial"
  | "transport"
  | "labour"
  | "electricity"
  | "consumables"
  | "maintenance"
  | "depreciation"
  | "other";

export const COST_LABELS: Record<CostComponentKey, string> = {
  rawMaterial: "Raw material",
  transport: "Transportation",
  labour: "Labour",
  electricity: "Electricity",
  consumables: "Consumables",
  maintenance: "Maintenance allocation",
  depreciation: "Machinery depreciation allocation",
  other: "Other processing expenses",
};

export interface CostComponent {
  key: CostComponentKey;
  label: string;
  amount: number | null; // null → unknown
  basis: string;
  missing: boolean;
}

export interface BatchCost {
  components: CostComponent[];
  total: number; // sum of known components
  complete: boolean; // false if any required component is unknown
  missing: string[];
  costPerUnit: number | null;
  yieldPct: number | null;
}

/** Required components: if unknown the batch cost is flagged incomplete. */
const REQUIRED: CostComponentKey[] = ["rawMaterial", "labour", "electricity"];

export function batchCost(b: BatchCostInput, inputQtyKg?: number): BatchCost {
  const raw = sum(b.inputs, (i) => i.qtyKg * i.unitCost);
  const comps: CostComponent[] = [
    { key: "rawMaterial", amount: r2(raw), basis: "Σ input lot qty × lot procurement rate" },
    { key: "transport", amount: b.transportCost, basis: "Recorded inbound transport for batch" },
    { key: "labour", amount: b.labourCost, basis: "Recorded operator shift labour" },
    { key: "electricity", amount: b.electricityCost, basis: "Metered kWh × tariff (recorded)" },
    { key: "consumables", amount: b.consumablesCost, basis: "Recorded consumables" },
    { key: "maintenance", amount: r2(b.maintenancePerHour * b.durationHours), basis: "Machine maintenance ₹/h × batch hours" },
    { key: "depreciation", amount: r2(b.depreciationPerHour * b.durationHours), basis: "Straight-line ₹/operating hour × batch hours" },
    { key: "other", amount: b.otherCost, basis: "Other approved processing expenses" },
  ].map((c) => ({
    ...c,
    key: c.key as CostComponentKey,
    label: COST_LABELS[c.key as CostComponentKey],
    missing: c.amount === null || c.amount === undefined,
    amount: c.amount ?? null,
  }));
  const missing = comps.filter((c) => c.missing && REQUIRED.includes(c.key)).map((c) => c.label);
  const total = r2(sum(comps, (c) => c.amount ?? 0));
  const out = b.outputQty ?? 0;
  return {
    components: comps,
    total,
    complete: missing.length === 0,
    missing,
    costPerUnit: out > 0 ? r2(total / out) : null,
    yieldPct: inputQtyKg && out ? r2((out / inputQtyKg) * 100) : null,
  };
}

// ───────────────────────── Sales revenue ───────────────────────────
export interface SalesOrderLike {
  id: string;
  status: string;
  invoiceStatus: string;
}
export interface SalesItemLike {
  salesOrderId: string;
  productId: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
}
export interface BuyerPaymentLike {
  salesOrderId: string | null;
  amount: number;
  status: string;
}

const COUNTED = new Set(["confirmed", "dispatched", "delivered"]);

export function orderValue(items: SalesItemLike[]) {
  return r2(sum(items, (i) => i.qty * i.unitPrice));
}

/**
 * Revenue figures are kept separate:
 *  - confirmed: value of confirmed / dispatched / delivered orders
 *  - invoiced: value of invoiced orders
 *  - realized: buyer payments actually received (completed)
 * Realized revenue is attributed to products pro-rata to each order's line values.
 */
export function salesSummary(orders: SalesOrderLike[], items: SalesItemLike[], payments: BuyerPaymentLike[]) {
  const byOrder = new Map<string, SalesItemLike[]>();
  for (const i of items) byOrder.set(i.salesOrderId, [...(byOrder.get(i.salesOrderId) ?? []), i]);
  const paidByOrder = new Map<string, number>();
  for (const p of payments)
    if (p.status === "completed" && p.salesOrderId)
      paidByOrder.set(p.salesOrderId, (paidByOrder.get(p.salesOrderId) ?? 0) + p.amount);

  let confirmed = 0, invoiced = 0, realized = 0, cogsRealized = 0;
  const perProduct = new Map<string, { qtySold: number; confirmed: number; invoiced: number; realized: number; cogs: number; cogsRealized: number }>();
  const pp = (id: string) => {
    if (!perProduct.has(id)) perProduct.set(id, { qtySold: 0, confirmed: 0, invoiced: 0, realized: 0, cogs: 0, cogsRealized: 0 });
    return perProduct.get(id)!;
  };
  for (const o of orders) {
    if (!COUNTED.has(o.status)) continue;
    const its = byOrder.get(o.id) ?? [];
    const value = orderValue(its);
    const paid = Math.min(paidByOrder.get(o.id) ?? 0, value);
    const realizedShare = value > 0 ? paid / value : 0;
    confirmed += value;
    if (o.invoiceStatus === "invoiced") invoiced += value;
    realized += paid;
    for (const i of its) {
      const line = i.qty * i.unitPrice;
      const cogs = i.qty * i.unitCost;
      const p = pp(i.productId);
      p.qtySold += i.qty;
      p.confirmed += line;
      if (o.invoiceStatus === "invoiced") p.invoiced += line;
      p.realized += line * realizedShare;
      p.cogs += cogs;
      p.cogsRealized += cogs * realizedShare;
      cogsRealized += cogs * realizedShare;
    }
  }
  const outstanding = invoiced - realized;
  return {
    confirmed: r2(confirmed),
    invoiced: r2(invoiced),
    realized: r2(realized),
    outstanding: r2(Math.max(0, outstanding)),
    cogsRealized: r2(cogsRealized),
    grossProfit: r2(realized - cogsRealized),
    grossMarginPct: margin(realized - cogsRealized, realized),
    perProduct,
  };
}

/** Gross profit = realized revenue − corresponding cost of goods sold. */
export function grossProfit(realizedRevenue: number, cogs: number) {
  return r2(realizedRevenue - cogs);
}

/** Gross margin % = gross profit ÷ realized revenue × 100. Null when no revenue. */
export function margin(profit: number, revenue: number): number | null {
  if (!revenue) return null;
  return r2((profit / revenue) * 100);
}

// ───────────────────────── Inventory ───────────────────────────────
export interface LotLike {
  receivedKg: number;
  availableKg: number;
  reservedKg: number;
  consumedKg: number;
  adjustedKg: number;
}
/** Lot balance identity: received + adjusted = available + reserved + consumed. */
export function lotBalanced(l: LotLike) {
  return Math.abs(l.receivedKg + l.adjustedKg - (l.availableKg + l.reservedKg + l.consumedKg)) < 0.01;
}

// ───────────────────────── Traceability ────────────────────────────
/**
 * Proportional-input allocation ESTIMATE: attributes a batch's output to source farmers
 * by their share of input quantity. Mixed material is not individually identifiable,
 * so the result is always labelled as an estimate.
 */
export function attributeOutput(
  inputs: { farmerId: string | null; qtyKg: number }[],
  outputQty: number,
) {
  const total = sum(inputs, (i) => i.qtyKg);
  const by = new Map<string, number>();
  for (const i of inputs) by.set(i.farmerId ?? "unknown", (by.get(i.farmerId ?? "unknown") ?? 0) + i.qtyKg);
  return [...by.entries()].map(([farmerId, qtyKg]) => ({
    farmerId,
    inputKg: r2(qtyKg),
    sharePct: total ? r2((qtyKg / total) * 100) : 0,
    estimatedOutput: total ? r2((qtyKg / total) * outputQty) : 0,
  }));
}

// ───────────────────────── Pricing suggestion ──────────────────────
export interface PriceSuggestionInput {
  historicalRates: number[];
  availableSupplyKg: number;
  demandKg: number;
  avgMoisturePct: number | null;
  transportCostPerKg: number;
  currentRate: number;
  rules: { supplyElasticity: number; moistureBaseline: number; moisturePenaltyPerPct: number; maxChangePct: number };
}

/** Transparent rule-based price suggestion. Returns every step of the calculation. */
export function suggestPrice(i: PriceSuggestionInput) {
  const hist = i.historicalRates.length ? sum(i.historicalRates, (x) => x) / i.historicalRates.length : i.currentRate;
  const ratio = i.demandKg > 0 ? i.availableSupplyKg / i.demandKg : 1;
  const supplyAdj = hist * i.rules.supplyElasticity * (1 - Math.min(ratio, 2)) ;
  const moistureAdj = i.avgMoisturePct === null ? 0 : -Math.max(0, i.avgMoisturePct - i.rules.moistureBaseline) * i.rules.moisturePenaltyPerPct;
  const transportAdj = -i.transportCostPerKg;
  let suggested = hist + supplyAdj + moistureAdj + transportAdj;
  const cap = i.currentRate * (i.rules.maxChangePct / 100);
  const capped = Math.max(i.currentRate - cap, Math.min(i.currentRate + cap, suggested));
  const wasCapped = Math.abs(capped - suggested) > 0.001;
  suggested = capped;
  return {
    steps: [
      { label: "Historical average purchase rate", value: r2(hist) },
      { label: `Supply/demand adjustment (supply ÷ demand = ${r2(ratio)})`, value: r2(supplyAdj) },
      { label: "Quality (moisture) adjustment", value: r2(moistureAdj) },
      { label: "Transport cost deduction", value: r2(transportAdj) },
      ...(wasCapped ? [{ label: `Capped to ±${i.rules.maxChangePct}% of current rate`, value: r2(suggested - (hist + supplyAdj + moistureAdj + transportAdj)) }] : []),
    ],
    suggested: r2(suggested),
    changePct: r2(((suggested - i.currentRate) / i.currentRate) * 100),
  };
}
