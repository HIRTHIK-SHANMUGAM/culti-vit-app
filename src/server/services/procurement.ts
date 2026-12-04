import { and, eq, ne } from "drizzle-orm";
import * as s from "@/db/schema";
import { assert, audit, diff, event, nextId, notify, PREFIX, round, type Ctx } from "../core";

export const ORDER_FLOW = [
  "draft",
  "proposed",
  "awaiting_approval",
  "sent_to_farmer",
  "accepted",
  "scheduled",
  "collected",
  "quality_checked",
  "completed",
] as const;

export interface OrderInput {
  materialTypeId: string;
  requiredQtyKg: number;
  orderDate?: string;
  requiredDate: string;
  targetRate: number;
  priority: string;
  notes?: string | null;
  status?: "draft" | "proposed";
  source?: "manual" | "agent";
}

function orderEvent(ctx: Ctx, orderId: string, status: string, note?: string) {
  ctx.db.insert(s.orderEvents).values({ id: nextId(ctx.db, PREFIX.orderEvent, 5), orderId, status, note: note ?? null, actor: ctx.actor, at: ctx.now }).run();
}

export function createOrder(ctx: Ctx, input: OrderInput) {
  assert(input.requiredQtyKg > 0, "Required quantity must be greater than zero");
  assert(input.targetRate > 0, "Target rate must be greater than zero");
  const orderDate = input.orderDate ?? ctx.now.slice(0, 10);
  assert(input.requiredDate >= orderDate, "Required date cannot be before the order date");
  const id = nextId(ctx.db, PREFIX.order);
  const status = input.status ?? "draft";
  ctx.db
    .insert(s.procurementOrders)
    .values({
      id,
      materialTypeId: input.materialTypeId,
      requiredQtyKg: input.requiredQtyKg,
      orderDate,
      requiredDate: input.requiredDate,
      status,
      targetRate: input.targetRate,
      priority: input.priority,
      notes: input.notes ?? null,
      createdBy: ctx.actor,
      source: input.source ?? "manual",
      isDemo: ctx.actorType === "system",
    })
    .run();
  orderEvent(ctx, id, status, "Order created");
  audit(ctx, "order.create", "procurement_order", id, null, { ...input, status });
  event(ctx, "order_created", `New procurement order ${id}`, `${(input.requiredQtyKg / 1000).toFixed(1)} t required by ${input.requiredDate}`, `/procurement/${id}`);
  return { id };
}

export function getOrder(ctx: Pick<Ctx, "db">, id: string) {
  const o = ctx.db.select().from(s.procurementOrders).where(eq(s.procurementOrders.id, id)).get();
  assert(o, "Procurement order not found");
  return o;
}

export function setOrderStatus(ctx: Ctx, id: string, status: string, note?: string) {
  const o = getOrder(ctx, id);
  if (o.status === status) return;
  assert(!["completed", "cancelled"].includes(o.status) || status === o.status, `Order is already ${o.status}`);
  ctx.db.update(s.procurementOrders).set({ status }).where(eq(s.procurementOrders.id, id)).run();
  orderEvent(ctx, id, status, note);
  audit(ctx, "order.status", "procurement_order", id, { status: o.status }, { status }, note);
}

export interface AllocationInput {
  orderId: string;
  farmerId: string;
  farmId?: string | null;
  allocatedQtyKg: number;
  agreedRate: number;
  estCollectionDate?: string | null;
}

export function addAllocation(ctx: Ctx, input: AllocationInput) {
  const o = getOrder(ctx, input.orderId);
  assert(!["completed", "cancelled"].includes(o.status), "Cannot allocate to a closed order");
  assert(input.allocatedQtyKg > 0, "Allocated quantity must be greater than zero");
  assert(input.agreedRate > 0, "Agreed rate must be greater than zero");
  const farmer = ctx.db.select().from(s.farmers).where(eq(s.farmers.id, input.farmerId)).get();
  assert(farmer, "Farmer not found");
  assert(farmer.accountStatus !== "suspended", "Farmer account is suspended");
  const existing = ctx.db
    .select()
    .from(s.orderAllocations)
    .where(and(eq(s.orderAllocations.orderId, o.id), ne(s.orderAllocations.status, "cancelled"), ne(s.orderAllocations.status, "declined")))
    .all();
  const total = existing.reduce((a, x) => a + x.allocatedQtyKg, 0) + input.allocatedQtyKg;
  assert(total <= o.requiredQtyKg * 1.1 + 0.001, `Allocations (${round(total / 1000, 2)} t) would exceed the order requirement by more than 10%`);
  const id = nextId(ctx.db, PREFIX.allocation);
  const status = ["sent_to_farmer", "accepted", "scheduled", "collected", "quality_checked"].includes(o.status) ? "sent" : "proposed";
  ctx.db
    .insert(s.orderAllocations)
    .values({ id, ...input, farmId: input.farmId ?? null, estCollectionDate: input.estCollectionDate ?? null, status, isDemo: ctx.actorType === "system" })
    .run();
  audit(ctx, "allocation.create", "order_allocation", id, null, { ...input, status });
  if (o.status === "draft") setOrderStatus(ctx, o.id, "proposed", "Farmer allocations proposed");
  return { id };
}

/** Sends all proposed allocations to farmers (after approval). */
export function sendOrderToFarmers(ctx: Ctx, orderId: string) {
  const o = getOrder(ctx, orderId);
  const allocs = ctx.db.select().from(s.orderAllocations).where(eq(s.orderAllocations.orderId, orderId)).all();
  assert(allocs.some((a) => a.status !== "cancelled"), "Add at least one farmer allocation before sending");
  for (const a of allocs) if (a.status === "proposed") ctx.db.update(s.orderAllocations).set({ status: "sent" }).where(eq(s.orderAllocations.id, a.id)).run();
  if (ORDER_FLOW.indexOf(o.status as never) < ORDER_FLOW.indexOf("sent_to_farmer")) setOrderStatus(ctx, orderId, "sent_to_farmer", "Allocation requests sent to farmers (simulated notification)");
}

export function updateAllocation(
  ctx: Ctx,
  id: string,
  action: "accept" | "decline" | "cancel" | "reschedule",
  opts: { acceptedQtyKg?: number; estCollectionDate?: string; note?: string } = {},
) {
  const a = ctx.db.select().from(s.orderAllocations).where(eq(s.orderAllocations.id, id)).get();
  assert(a, "Allocation not found");
  assert(!["collected", "cancelled"].includes(a.status), `Allocation is already ${a.status}`);
  let patch: Partial<typeof a> = {};
  if (action === "accept") {
    const q = opts.acceptedQtyKg ?? a.allocatedQtyKg;
    assert(q > 0 && q <= a.allocatedQtyKg, "Accepted quantity must be between 0 and the allocated quantity");
    patch = { status: "accepted", acceptedQtyKg: q };
  } else if (action === "decline") patch = { status: "declined", acceptedQtyKg: 0 };
  else if (action === "cancel") patch = { status: "cancelled" };
  else {
    assert(opts.estCollectionDate, "New collection date required");
    patch = { estCollectionDate: opts.estCollectionDate };
  }
  const d = diff(a as unknown as Record<string, unknown>, patch as Record<string, unknown>);
  ctx.db.update(s.orderAllocations).set(patch).where(eq(s.orderAllocations.id, id)).run();
  audit(ctx, `allocation.${action}`, "order_allocation", id, d.before, d.after, opts.note);
  if (action === "decline") {
    ctx.db.insert(s.exceptions).values({
      id: nextId(ctx.db, PREFIX.exception), title: `Allocation ${id} declined by farmer`, category: "procurement", severity: "medium",
      relatedType: "procurement_order", relatedId: a.orderId, description: `Farmer ${a.farmerId} declined ${round(a.allocatedQtyKg / 1000, 2)} t. Order may face a supply shortfall.`,
      evidence: { allocation: id, farmer: a.farmerId, qtyKg: a.allocatedQtyKg }, createdAt: ctx.now, status: "open", source: "system", ruleKey: "unaccepted_order",
    }).run();
  }
  recomputeOrderStatus(ctx, a.orderId);
}

/** Advances order status automatically from the state of its allocations / collections. */
export function recomputeOrderStatus(ctx: Ctx, orderId: string) {
  const o = getOrder(ctx, orderId);
  if (["draft", "proposed", "awaiting_approval", "completed", "cancelled"].includes(o.status)) return;
  const allocs = ctx.db.select().from(s.orderAllocations).where(eq(s.orderAllocations.orderId, orderId)).all().filter((a) => !["cancelled", "declined"].includes(a.status));
  if (!allocs.length) return;
  const delivered = allocs.reduce((x, a) => x + a.deliveredQtyKg, 0);
  const allCollected = allocs.every((a) => a.status === "collected");
  const anyCollected = allocs.some((a) => a.status === "collected");
  const allScheduledOrBeyond = allocs.every((a) => ["scheduled", "collected"].includes(a.status));
  const allAccepted = allocs.every((a) => ["accepted", "scheduled", "collected"].includes(a.status));
  let target = o.status;
  if (allCollected && delivered >= o.requiredQtyKg * 0.95) target = "completed";
  else if (allCollected) target = "quality_checked";
  else if (anyCollected) target = "collected";
  else if (allScheduledOrBeyond) target = "scheduled";
  else if (allAccepted) target = "accepted";
  if (target !== o.status && ORDER_FLOW.indexOf(target as never) > ORDER_FLOW.indexOf(o.status as never)) {
    setOrderStatus(ctx, orderId, target, "Status advanced automatically");
    if (target === "completed") event(ctx, "order_completed", `Procurement order ${orderId} completed`, `${round(delivered / 1000, 2)} t delivered`, `/procurement/${orderId}`);
  }
}

export function cancelOrder(ctx: Ctx, orderId: string, reason: string) {
  assert(reason?.trim(), "A cancellation reason is required");
  const allocs = ctx.db.select().from(s.orderAllocations).where(eq(s.orderAllocations.orderId, orderId)).all();
  for (const a of allocs) if (!["collected", "cancelled", "declined"].includes(a.status)) ctx.db.update(s.orderAllocations).set({ status: "cancelled" }).where(eq(s.orderAllocations.id, a.id)).run();
  ctx.db.update(s.collectionAssignments).set({ status: "cancelled" }).where(and(eq(s.collectionAssignments.orderId, orderId), eq(s.collectionAssignments.status, "scheduled"))).run();
  setOrderStatus(ctx, orderId, "cancelled", reason);
}

// ───────────────────────── Contracts & pricing ─────────────────────
export interface ContractInput {
  farmerId: string;
  materialTypeId: string;
  baseRate: number;
  effectiveDate: string;
  expiryDate: string;
  minQtyKg?: number | null;
  maxQtyKg?: number | null;
  qualityAdjustments?: s.QualityAdjustment[];
  terms?: string | null;
}
export function createContract(ctx: Ctx, input: ContractInput) {
  assert(input.baseRate > 0, "Base rate must be positive");
  assert(input.expiryDate > input.effectiveDate, "Expiry date must be after the effective date");
  if (input.minQtyKg != null && input.maxQtyKg != null) assert(input.maxQtyKg >= input.minQtyKg, "Maximum commitment must be ≥ minimum");
  const id = nextId(ctx.db, PREFIX.contract);
  const today = ctx.now.slice(0, 10);
  const status = input.expiryDate < today ? "expired" : input.effectiveDate > today ? "draft" : "active";
  ctx.db.insert(s.supplierContracts).values({ id, ...input, minQtyKg: input.minQtyKg ?? null, maxQtyKg: input.maxQtyKg ?? null, qualityAdjustments: input.qualityAdjustments ?? [], terms: input.terms ?? null, status, isDemo: ctx.actorType === "system" }).run();
  audit(ctx, "contract.create", "supplier_contract", id, null, { ...input, status });
  return { id };
}

/** Changes an agreed contract rate. Always records old/new value, date and approver. */
export function changeContractRate(ctx: Ctx, contractId: string, newRate: number, reason: string) {
  const c = ctx.db.select().from(s.supplierContracts).where(eq(s.supplierContracts.id, contractId)).get();
  assert(c, "Contract not found");
  assert(newRate > 0, "Rate must be positive");
  assert(reason?.trim(), "A reason is required for rate changes");
  ctx.db.update(s.supplierContracts).set({ baseRate: newRate }).where(eq(s.supplierContracts.id, contractId)).run();
  ctx.db.insert(s.priceHistory).values({ id: nextId(ctx.db, PREFIX.priceHistory), entityType: "contract", entityId: contractId, field: "baseRate", oldValue: c.baseRate, newValue: newRate, reason, approvedBy: ctx.actor, changedAt: ctx.now }).run();
  audit(ctx, "contract.rate_change", "supplier_contract", contractId, { baseRate: c.baseRate }, { baseRate: newRate }, reason);
}

export function setContractStatus(ctx: Ctx, contractId: string, status: string) {
  const c = ctx.db.select().from(s.supplierContracts).where(eq(s.supplierContracts.id, contractId)).get();
  assert(c, "Contract not found");
  ctx.db.update(s.supplierContracts).set({ status }).where(eq(s.supplierContracts.id, contractId)).run();
  audit(ctx, "contract.status", "supplier_contract", contractId, { status: c.status }, { status });
}

export interface RateInput {
  materialTypeId: string;
  region?: string;
  baseRate: number;
  qualityAdj: number;
  transportAdj: number;
  effectiveDate: string;
  expiryDate?: string | null;
}
/** Publishes a new official rate, superseding the current active one (must be called by an approver). */
export function publishRate(ctx: Ctx, input: RateInput, reason: string) {
  const approvedRate = round(input.baseRate + input.qualityAdj + input.transportAdj);
  assert(approvedRate > 0, "Resulting rate must be positive");
  const region = input.region ?? "All regions";
  const current = ctx.db.select().from(s.priceRates).where(and(eq(s.priceRates.materialTypeId, input.materialTypeId), eq(s.priceRates.status, "active"), eq(s.priceRates.region, region))).get();
  if (current) ctx.db.update(s.priceRates).set({ status: "superseded", expiryDate: input.effectiveDate }).where(eq(s.priceRates.id, current.id)).run();
  const id = nextId(ctx.db, PREFIX.rate);
  ctx.db.insert(s.priceRates).values({ id, ...input, region, expiryDate: input.expiryDate ?? null, approvedRate, status: "active", approvedBy: ctx.actor }).run();
  ctx.db.insert(s.priceHistory).values({ id: nextId(ctx.db, PREFIX.priceHistory), entityType: "rate", entityId: input.materialTypeId, field: "approvedRate", oldValue: current?.approvedRate ?? null, newValue: approvedRate, reason, approvedBy: ctx.actor, changedAt: ctx.now }).run();
  audit(ctx, "rate.publish", "price_rate", id, current ? { approvedRate: current.approvedRate } : null, { approvedRate }, reason);
  notify(ctx, "rate_updated", `Official rate updated (${input.materialTypeId})`, { body: `₹${current?.approvedRate ?? "—"} → ₹${approvedRate}/kg`, link: "/contracts?tab=pricing", severity: "info" });
  return { id, approvedRate };
}
