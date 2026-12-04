import "server-only";
import { and, eq } from "drizzle-orm";
import * as s from "@/db/schema";
import { haversineKm, PLANT } from "@/lib/geo";
import { addDays } from "@/lib/utils";
import { assert, type Ctx, type Tx } from "../core";
import { requestApproval } from "../services/approvals";
import { agentCtx, inr, kg, logActivity } from "./runtime";

export interface PlanInput { materialId: string; qtyKg: number; needBy: string }
export interface PlanRow { farmerId: string; farmer: string; village: string; farmId: string | null; distanceKm: number; availableKg: number; allocateKg: number; rate: number; rateSource: "contract" | "official"; window: string; value: number }
export interface ProcurementPlan {
  input: PlanInput; material: string; officialRate: number; rows: PlanRow[]; allocatedKg: number; shortfallKg: number; estCost: number; avgRate: number; skipped: { farmer: string; reason: string }[];
  collectDate: string; rationale: string[];
}

const OPEN = ["proposed", "sent", "accepted", "scheduled"];
/** Share of a crop's estimated biomass that can realistically be collected. */
const COLLECTABLE = 0.6;
const MAX_PER_FARMER_KG = 6000;

/**
 * Procurement Agent (SIMULATED, rule-based): ranks active farmers with harvest-ready biomass of the requested
 * material by distance to the plant, then fills the requested quantity. Rates come from the farmer's active
 * contract if one exists, otherwise from the official rate. Nothing is saved until an administrator approves.
 */
export function planProcurement(db: Tx, input: PlanInput, today: string): ProcurementPlan {
  const mat = db.select().from(s.materialTypes).where(eq(s.materialTypes.id, input.materialId)).get();
  assert(mat, "Select a material");
  assert(input.qtyKg > 0, "Quantity must be greater than zero");
  assert(input.needBy >= today, "Required date cannot be in the past");
  const official = db.select().from(s.priceRates).where(and(eq(s.priceRates.materialTypeId, mat.id), eq(s.priceRates.status, "active"))).get();
  assert(official, `No active official rate for ${mat.name}. Publish a rate first.`);
  const contracts = db.select().from(s.supplierContracts).where(and(eq(s.supplierContracts.materialTypeId, mat.id), eq(s.supplierContracts.status, "active"))).all().filter((c) => c.effectiveDate <= today && c.expiryDate >= today);
  const crops = db.select().from(s.cropRecords).where(eq(s.cropRecords.materialTypeId, mat.id)).all();
  const farmers = db.select().from(s.farmers).all();
  const farms = db.select().from(s.farms).all();
  const open = db.select().from(s.orderAllocations).all().filter((a) => OPEN.includes(a.status));
  const orders = new Map(db.select().from(s.procurementOrders).all().map((o) => [o.id, o]));

  const skipped: ProcurementPlan["skipped"] = [];
  const cands: Omit<PlanRow, "allocateKg" | "value">[] = [];
  for (const f of farmers) {
    const fc = crops.filter((c) => c.farmerId === f.id);
    if (!fc.length) continue;
    if (f.accountStatus !== "active") { skipped.push({ farmer: f.fullName, reason: `Account is ${f.accountStatus}` }); continue; }
    const ready = fc.filter((c) => (c.harvestEnd ?? "") >= today && (c.harvestStart ?? "0000") <= input.needBy);
    if (!ready.length) { skipped.push({ farmer: f.fullName, reason: "No harvest-ready crop before the required date" }); continue; }
    const est = ready.reduce((a, c) => a + c.estimatedBiomassKg, 0) * COLLECTABLE;
    const committed = open.filter((a) => a.farmerId === f.id && orders.get(a.orderId)?.materialTypeId === mat.id).reduce((a, x) => a + x.allocatedQtyKg, 0);
    const avail = Math.max(0, Math.floor((est - committed) / 50) * 50);
    if (avail < 500) { skipped.push({ farmer: f.fullName, reason: committed ? "Supply already committed to other orders" : "Estimated collectable biomass below 500 kg" }); continue; }
    const c = contracts.find((x) => x.farmerId === f.id);
    const farm = farms.find((x) => x.farmerId === f.id);
    const loc = f.lat != null && f.lng != null ? { lat: f.lat, lng: f.lng } : null;
    cands.push({
      farmerId: f.id, farmer: f.fullName, village: f.village, farmId: farm?.id ?? null, distanceKm: loc ? Math.round(haversineKm(PLANT, loc) * 10) / 10 : 99, availableKg: avail,
      rate: c?.baseRate ?? official.approvedRate, rateSource: c ? "contract" : "official", window: `${ready[0].harvestStart ?? "?"} → ${ready[0].harvestEnd ?? "?"}`,
    });
  }
  cands.sort((a, b) => a.distanceKm - b.distanceKm || b.availableKg - a.availableKg);
  let left = input.qtyKg;
  const rows: PlanRow[] = [];
  for (const c of cands) {
    if (left <= 0) break;
    const take = Math.min(left, c.availableKg, MAX_PER_FARMER_KG);
    const alloc = Math.floor(take / 50) * 50 || take;
    rows.push({ ...c, allocateKg: alloc, value: Math.round(alloc * c.rate) });
    left -= alloc;
  }
  const allocated = rows.reduce((a, r) => a + r.allocateKg, 0);
  const cost = rows.reduce((a, r) => a + r.value, 0);
  const collectDate = addDays(today, 1) > input.needBy ? input.needBy : addDays(today, Math.min(3, Math.max(1, Math.floor((new Date(input.needBy).getTime() - new Date(today).getTime()) / 86400000) - 1)));
  return {
    input, material: mat.name, officialRate: official.approvedRate, rows, allocatedKg: allocated, shortfallKg: Math.max(0, input.qtyKg - allocated), estCost: cost, avgRate: allocated ? Math.round((cost / allocated) * 100) / 100 : 0, skipped: skipped.slice(0, 8), collectDate,
    rationale: [
      `Considered active farmers with ${mat.name.toLowerCase()} harvest windows that start on or before ${input.needBy} and have not ended.`,
      `Collectable biomass assumed at ${COLLECTABLE * 100}% of each farmer's estimate, minus quantity already committed to open orders.`,
      "Farmers are ranked nearest-first to the plant to minimise transport; no farmer is asked for more than one vehicle load.",
      `Contract rates are used where an active contract exists; otherwise the official rate ${"₹" + official.approvedRate.toFixed(2)}/kg.`,
    ],
  };
}

/** Recomputes the plan on the server (never trusts a client-supplied plan) and queues it for approval. */
export function submitProcurementPlan(ctx: Ctx, input: PlanInput) {
  const plan = planProcurement(ctx.db, input, ctx.now.slice(0, 10));
  assert(plan.rows.length > 0, "The agent found no eligible farmers — nothing to propose");
  const a = agentCtx(ctx, "procurement");
  const target = plan.avgRate || plan.officialRate;
  const apr = requestApproval(a, {
    actionType: "procurement_order", agentKey: "procurement", title: `Raise procurement order: ${kg(plan.allocatedKg)} ${plan.material} by ${input.needBy}`, relatedType: "material", relatedId: input.materialId,
    payload: { order: { materialTypeId: input.materialId, requiredQtyKg: input.qtyKg, requiredDate: input.needBy, targetRate: Math.round(target * 100) / 100, priority: plan.shortfallKg > 0 ? "high" : "normal", notes: "Proposed by the Procurement Agent (simulated)" }, allocations: plan.rows.map((r) => ({ farmerId: r.farmerId, farmId: r.farmId, allocatedQtyKg: r.allocateKg, agreedRate: r.rate, estCollectionDate: plan.collectDate })) },
    supporting: [{ label: "Requested", value: `${kg(input.qtyKg)} of ${plan.material} by ${input.needBy}` }, { label: "Allocated", value: `${kg(plan.allocatedKg)} across ${plan.rows.length} farmers${plan.shortfallKg ? ` (shortfall ${kg(plan.shortfallKg)})` : ""}` }, { label: "Estimated cost", value: `${inr(plan.estCost)} at avg ₹${plan.avgRate.toFixed(2)}/kg` }, { label: "On approval", value: "An order is created and sent to the listed farmers" }],
  });
  logActivity(a, "procurement", `Drafted procurement plan for ${kg(input.qtyKg)} ${plan.material}`, { related: ["material", input.materialId], result: `${plan.rows.length} farmers, ${inr(plan.estCost)}; awaiting approval`, status: "waiting_approval", approvalId: apr.id });
  return { approvalId: apr.id, plan };
}
