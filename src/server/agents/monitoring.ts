import "server-only";
import { eq } from "drizzle-orm";
import * as s from "@/db/schema";
import { addDays } from "@/lib/utils";
import { audit, getSetting, nextId, PREFIX, type Ctx } from "../core";
import { requestApproval } from "../services/approvals";
import { computeBatchCost, evaluateMaintenanceRules, scheduleMaintenance } from "../services/production";
import { farmerPayables } from "../queries/metrics";
import { agentCtx, inr, kg, logActivity } from "./runtime";

const OPEN_STATES = ["draft", "open", "acknowledged", "in_progress", "waiting"];

// ───────────────────────── Maintenance rule agent ─────────────────────
/**
 * Maintenance Agent (SIMULATED, RULE-BASED): evaluates transparent thresholds and drafts maintenance tasks.
 * Drafts stay in "draft" until an administrator approves them in the Approval Center.
 */
export function runMaintenanceAgent(ctx: Ctx) {
  const a = agentCtx(ctx, "maintenance");
  const today = ctx.now.slice(0, 10);
  const th = getSetting(ctx.db, "thresholds", { maintenanceHoursWarning: 10, maintenanceDaysWarning: 7 }) as { maintenanceHoursWarning: number; maintenanceDaysWarning: number };
  const findings = evaluateMaintenanceRules(ctx.db, today, { hoursWarning: th.maintenanceHoursWarning, daysWarning: th.maintenanceDaysWarning });
  const tasks = ctx.db.select().from(s.maintenanceRecords).all();
  const created: { machine: string; machineId: string; task: string; rule: string; maintenanceId: string; approvalId: string }[] = [];
  const skipped: { machine: string; rule: string; reason: string }[] = [];
  for (const f of findings) {
    const open = tasks.filter((t) => t.machineId === f.machineId && ["draft", "scheduled", "in_progress"].includes(t.status));
    if (f.ruleKey.startsWith("maintenance_date_")) { skipped.push({ machine: f.machineName, rule: f.rule, reason: "Already tracked by an existing scheduled task" }); continue; }
    if (open.some((t) => (t.notes ?? "").includes(f.ruleKey)) || (open.length && !f.ruleKey.startsWith("sensor:"))) { skipped.push({ machine: f.machineName, rule: f.rule, reason: "An open task already covers this machine" }); continue; }
    const { id } = scheduleMaintenance(a, { machineId: f.machineId, task: f.recommendation.slice(0, 140), type: f.ruleKey.startsWith("sensor:") ? "inspection" : "scheduled", scheduledDate: addDays(today, f.severity === "high" ? 1 : 3), status: "draft", source: "agent", notes: `[${f.ruleKey}] ${f.rule}. ${f.detail}` });
    const apr = requestApproval(a, { actionType: "maintenance_task", agentKey: "maintenance", title: `Schedule maintenance: ${f.machineName} — ${f.detail}`, relatedType: "maintenance", relatedId: id, payload: { maintenanceId: id }, supporting: [{ label: "Rule triggered", value: f.rule }, { label: "Evidence", value: Object.entries(f.evidence).map(([k, v]) => `${k}: ${v}`).join(" · ") || f.detail }, { label: "Method", value: "Rule-based thresholds — not predictive AI" }] });
    logActivity(a, "maintenance", `Drafted maintenance task ${id} for ${f.machineName}`, { related: ["maintenance", id], result: f.rule, status: "waiting_approval", approvalId: apr.id });
    created.push({ machine: f.machineName, machineId: f.machineId, task: f.recommendation, rule: f.rule, maintenanceId: id, approvalId: apr.id });
    tasks.push({ id, machineId: f.machineId, task: "", type: "scheduled", scheduledDate: null, dueHours: null, completedAt: null, responsible: null, cost: null, status: "draft", notes: f.ruleKey, source: "agent" });
  }
  if (!created.length) logActivity(a, "maintenance", "Evaluated maintenance rules", { result: `${findings.length} finding(s); no new tasks needed`, status: "completed" });
  return { findings, created, skipped };
}

// ───────────────────────── Exception monitoring agent ─────────────────
export interface DraftFinding { ruleKey: string; title: string; category: string; severity: "low" | "medium" | "high"; relatedType: string; relatedId: string; description: string; evidence: Record<string, string | number> }

/** Pure detection pass: returns candidate exceptions; nothing is written. */
export function detectAnomalies(ctx: Pick<Ctx, "db" | "now">): DraftFinding[] {
  const db = ctx.db;
  const today = ctx.now.slice(0, 10);
  const th = getSetting(db, "thresholds", { weightDiscrepancyPct: 15, landAreaDiscrepancyPct: 15, lowInventoryKg: 3000, farmerPaymentOverdueDays: 30 }) as Record<string, number>;
  const out: DraftFinding[] = [];
  const farmers = new Map(db.select({ id: s.farmers.id, n: s.farmers.fullName }).from(s.farmers).all().map((f) => [f.id, f.n]));

  for (const c of db.select().from(s.collectionRecords).all()) {
    if (c.completedAt.slice(0, 10) < addDays(today, -45)) continue;
    const dev = c.expectedQtyKg ? Math.abs(c.netKg - c.expectedQtyKg) / c.expectedQtyKg * 100 : 0;
    if (dev > th.weightDiscrepancyPct) out.push({ ruleKey: `weight_discrepancy:${c.id}`, title: `Weighed quantity differs ${dev.toFixed(0)}% from expected on ${c.id}`, category: "collection", severity: dev > 30 ? "high" : "medium", relatedType: "collection", relatedId: c.id, description: `${farmers.get(c.farmerId) ?? c.farmerId}: expected ${kg(c.expectedQtyKg)}, weighed ${kg(c.netKg)}. Threshold is ${th.weightDiscrepancyPct}%.`, evidence: { expectedKg: c.expectedQtyKg, netKg: c.netKg, deviationPct: Math.round(dev) } });
    if (!c.farmerConfirmed && c.completedAt.slice(0, 10) <= addDays(today, -2)) out.push({ ruleKey: `unconfirmed:${c.id}`, title: `Farmer has not confirmed receipt ${c.receiptNo}`, category: "collection", severity: "low", relatedType: "collection", relatedId: c.id, description: `${farmers.get(c.farmerId) ?? c.farmerId} has not confirmed the weighment recorded on ${c.completedAt.slice(0, 10)}.`, evidence: { netKg: c.netKg } });
  }
  const mats = db.select().from(s.materialTypes).all();
  const lots = db.select().from(s.inventoryLots).all();
  for (const m of mats) {
    const stock = lots.filter((l) => l.materialTypeId === m.id).reduce((a, l) => a + l.availableKg, 0);
    if (stock < th.lowInventoryKg && lots.some((l) => l.materialTypeId === m.id)) out.push({ ruleKey: `low_inventory:${m.id}`, title: `Low raw stock: ${m.name}`, category: "inventory", severity: stock < th.lowInventoryKg / 3 ? "high" : "medium", relatedType: "material", relatedId: m.id, description: `Only ${kg(stock)} available; the threshold is ${kg(th.lowInventoryKg)}.`, evidence: { availableKg: Math.round(stock), thresholdKg: th.lowInventoryKg } });
  }
  for (const f of farmerPayables()) {
    if (f.oldestUnpaid && f.pending > 0.5 && f.oldestUnpaid < addDays(today, -th.farmerPaymentOverdueDays)) out.push({ ruleKey: `payment_overdue:${f.id}`, title: `Farmer payment overdue: ${f.fullName}`, category: "finance", severity: "medium", relatedType: "farmer", relatedId: f.id, description: `${inr(f.pending)} outstanding since ${f.oldestUnpaid} (> ${th.farmerPaymentOverdueDays} days).`, evidence: { pending: Math.round(f.pending), since: f.oldestUnpaid } });
  }
  for (const p of db.select().from(s.landParcels).all()) {
    if (p.registryAreaAcres && p.declaredAreaAcres && Math.abs(p.declaredAreaAcres - p.registryAreaAcres) / p.registryAreaAcres * 100 > th.landAreaDiscrepancyPct)
      out.push({ ruleKey: `land_area_discrepancy:${p.id}`, title: `Land-area discrepancy on ${p.id}`, category: "farmer_land", severity: "medium", relatedType: "parcel", relatedId: p.id, description: `Declared ${p.declaredAreaAcres} ac vs mock registry ${p.registryAreaAcres} ac.`, evidence: { declared: p.declaredAreaAcres, registry: p.registryAreaAcres } });
  }
  for (const b of db.select().from(s.productionBatches).where(eq(s.productionBatches.status, "completed")).all()) {
    const c = computeBatchCost(db, b.id);
    if (!c.complete) out.push({ ruleKey: `incomplete_cost:${b.id}`, title: `Incomplete production cost on ${b.id}`, category: "finance", severity: "medium", relatedType: "production_batch", relatedId: b.id, description: `Missing: ${c.missing.join(", ")}. Product cost and profit are provisional.`, evidence: { missing: c.missing.join(", ") } });
  }
  for (const p of db.select().from(s.payments).all()) {
    if (!p.reconciled && p.partyType === "buyer") out.push({ ruleKey: `unreconciled:${p.id}`, title: `Buyer payment ${p.id} is not reconciled`, category: "finance", severity: "low", relatedType: "payment", relatedId: p.id, description: `${inr(p.amount)} received on ${p.date} has not been matched to an invoice.`, evidence: { amount: p.amount } });
  }
  for (const i of db.select().from(s.salesOrderItems).all()) {
    if (i.unitPrice < i.unitCost) out.push({ ruleKey: `below_cost:${i.id}`, title: `Sold below cost on order ${i.salesOrderId}`, category: "finance", severity: "high", relatedType: "sales_order", relatedId: i.salesOrderId, description: `Unit price ₹${i.unitPrice.toFixed(2)} is below unit cost ₹${i.unitCost.toFixed(2)}.`, evidence: { unitPrice: i.unitPrice, unitCost: i.unitCost } });
  }
  const rank = { high: 0, medium: 1, low: 2 } as const;
  return out.sort((x, y) => rank[x.severity] - rank[y.severity]);
}

/** Scans operations and DRAFTS exceptions. A draft is not an exception until an administrator confirms it. */
export function runExceptionScan(ctx: Ctx, limit = 8) {
  const a = agentCtx(ctx, "exceptions");
  const found = detectAnomalies(ctx);
  const existing = ctx.db.select().from(s.exceptions).all().filter((e) => e.ruleKey && OPEN_STATES.includes(e.status));
  const known = new Set(existing.map((e) => e.ruleKey));
  const family = (k: string | null) => (k ?? "").split(":")[0];
  const fresh = found.filter((f) => !known.has(f.ruleKey) && !existing.some((e) => e.relatedId === f.relatedId && family(e.ruleKey) === family(f.ruleKey)));
  const created: { id: string; title: string; severity: string; approvalId: string; ruleKey: string }[] = [];
  for (const f of fresh.slice(0, limit)) {
    const id = nextId(ctx.db, PREFIX.exception);
    ctx.db.insert(s.exceptions).values({ id, title: f.title, category: f.category, severity: f.severity, relatedType: f.relatedType, relatedId: f.relatedId, description: f.description, evidence: f.evidence, createdAt: ctx.now, status: "draft", source: "agent", ruleKey: f.ruleKey }).run();
    audit(a, "exception.draft", "exception", id, null, { title: f.title, severity: f.severity, ruleKey: f.ruleKey });
    const apr = requestApproval(a, { actionType: "exception_draft", agentKey: "exceptions", title: `Open exception: ${f.title}`, relatedType: "exception", relatedId: id, payload: { exceptionId: id }, supporting: [{ label: "Rule", value: f.ruleKey.split(":")[0].replace(/_/g, " ") }, { label: "Severity", value: f.severity }, { label: "Finding", value: f.description }] });
    logActivity(a, "exceptions", `Drafted exception ${id}`, { related: ["exception", id], result: f.title, status: "waiting_approval", approvalId: apr.id });
    created.push({ id, title: f.title, severity: f.severity, approvalId: apr.id, ruleKey: f.ruleKey });
  }
  if (!created.length) logActivity(a, "exceptions", "Scanned operations for anomalies", { result: `${found.length} candidate(s); all already tracked`, status: "completed" });
  return { checked: 8, candidates: found.length, alreadyTracked: found.length - fresh.length, created, remaining: Math.max(0, fresh.length - limit) };
}
