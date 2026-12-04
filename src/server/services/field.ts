import { and, eq, inArray } from "drizzle-orm";
import * as s from "@/db/schema";
import { supplyValue } from "@/lib/calc";
import { assert, audit, event, nextId, notify, PREFIX, round, type Ctx } from "../core";
import { getOrder, recomputeOrderStatus, setOrderStatus } from "./procurement";

export interface OperatorInput {
  name: string;
  phone: string;
  roles: ("field" | "machine")[];
  status?: string;
  location: string;
  skills?: string[];
  joinedAt?: string;
}
export function createOperator(ctx: Ctx, input: OperatorInput) {
  assert(input.roles.length > 0, "Select at least one operator role");
  const id = nextId(ctx.db, PREFIX.operator);
  ctx.db.insert(s.operators).values({ id, ...input, status: input.status ?? "active", skills: input.skills ?? [], joinedAt: input.joinedAt ?? ctx.now.slice(0, 10), isDemo: ctx.actorType === "system" }).run();
  audit(ctx, "operator.create", "operator", id, null, { ...input });
  return { id };
}
export function updateOperator(ctx: Ctx, id: string, patch: Partial<OperatorInput>) {
  const o = ctx.db.select().from(s.operators).where(eq(s.operators.id, id)).get();
  assert(o, "Operator not found");
  if (patch.roles) assert(patch.roles.length > 0, "Select at least one operator role");
  ctx.db.update(s.operators).set(patch).where(eq(s.operators.id, id)).run();
  audit(ctx, "operator.update", "operator", id, { status: o.status, roles: o.roles, location: o.location }, { ...patch });
  return { id };
}

export interface VehicleInput {
  regNumber: string;
  type: string;
  capacityKg: number;
  status?: string;
  homeOperatorId?: string | null;
}
export function createVehicle(ctx: Ctx, input: VehicleInput) {
  assert(input.capacityKg > 0, "Capacity must be positive");
  const id = nextId(ctx.db, PREFIX.vehicle, 3);
  ctx.db.insert(s.vehicles).values({ id, ...input, status: input.status ?? "available", homeOperatorId: input.homeOperatorId ?? null, isDemo: ctx.actorType === "system" }).run();
  audit(ctx, "vehicle.create", "vehicle", id, null, { ...input });
  return { id };
}
export function setVehicleStatus(ctx: Ctx, id: string, status: string) {
  const v = ctx.db.select().from(s.vehicles).where(eq(s.vehicles.id, id)).get();
  assert(v, "Vehicle not found");
  ctx.db.update(s.vehicles).set({ status }).where(eq(s.vehicles.id, id)).run();
  audit(ctx, "vehicle.status", "vehicle", id, { status: v.status }, { status });
}

export interface AssignmentInput {
  orderId: string;
  allocationId?: string | null;
  farmerId: string;
  farmId?: string | null;
  operatorId: string;
  vehicleId: string;
  scheduledDate: string;
  scheduledTime: string;
  expectedQtyKg: number;
  destination: string;
}

export function createAssignment(ctx: Ctx, input: AssignmentInput) {
  const order = getOrder(ctx, input.orderId);
  assert(!["completed", "cancelled", "draft", "awaiting_approval"].includes(order.status), `Order ${order.id} is ${order.status.replace(/_/g, " ")} and cannot be dispatched`);
  assert(input.expectedQtyKg > 0, "Expected quantity must be positive");
  const op = ctx.db.select().from(s.operators).where(eq(s.operators.id, input.operatorId)).get();
  assert(op, "Operator not found");
  assert(op.roles.includes("field"), `${op.name} is not authorised as a field collection operator`);
  assert(op.status === "active", `${op.name} is not active (${op.status})`);
  const v = ctx.db.select().from(s.vehicles).where(eq(s.vehicles.id, input.vehicleId)).get();
  assert(v, "Vehicle not found");
  assert(v.status !== "maintenance", `Vehicle ${v.regNumber} is under maintenance`);
  assert(input.expectedQtyKg <= v.capacityKg, `Expected ${input.expectedQtyKg} kg exceeds vehicle capacity ${v.capacityKg} kg`);
  const clash = ctx.db
    .select()
    .from(s.collectionAssignments)
    .where(and(eq(s.collectionAssignments.operatorId, op.id), eq(s.collectionAssignments.scheduledDate, input.scheduledDate), eq(s.collectionAssignments.scheduledTime, input.scheduledTime), inArray(s.collectionAssignments.status, ["scheduled", "in_progress"])))
    .get();
  assert(!clash, `${op.name} already has assignment ${clash?.id} at ${input.scheduledTime} on ${input.scheduledDate}`);
  let allocationId = input.allocationId ?? null;
  if (!allocationId) {
    const al = ctx.db.select().from(s.orderAllocations).where(and(eq(s.orderAllocations.orderId, order.id), eq(s.orderAllocations.farmerId, input.farmerId))).all().find((a) => !["cancelled", "declined", "collected"].includes(a.status));
    allocationId = al?.id ?? null;
  }
  assert(allocationId, `Farmer ${input.farmerId} has no open allocation on order ${order.id}`);
  const id = nextId(ctx.db, PREFIX.assignment);
  ctx.db.insert(s.collectionAssignments).values({ id, ...input, allocationId, farmId: input.farmId ?? null, status: "scheduled", createdAt: ctx.now, isDemo: ctx.actorType === "system" }).run();
  ctx.db.update(s.orderAllocations).set({ status: "scheduled", estCollectionDate: input.scheduledDate }).where(eq(s.orderAllocations.id, allocationId)).run();
  audit(ctx, "assignment.create", "collection_assignment", id, null, { ...input, allocationId });
  event(ctx, "operator_assigned", `${op.name} assigned to collect from ${input.farmerId}`, `${input.scheduledDate} ${input.scheduledTime} · ${round(input.expectedQtyKg / 1000, 2)} t · ${v.regNumber}`, `/dispatch?assignment=${id}`);
  recomputeOrderStatus(ctx, order.id);
  return { id };
}

export function setAssignmentStatus(ctx: Ctx, id: string, status: "in_progress" | "delayed" | "cancelled" | "scheduled", note?: string) {
  const a = ctx.db.select().from(s.collectionAssignments).where(eq(s.collectionAssignments.id, id)).get();
  assert(a, "Assignment not found");
  assert(a.status !== "completed", "Assignment already completed");
  ctx.db.update(s.collectionAssignments).set({ status }).where(eq(s.collectionAssignments.id, id)).run();
  audit(ctx, "assignment.status", "collection_assignment", id, { status: a.status }, { status }, note);
  if (status === "in_progress") ctx.db.update(s.vehicles).set({ status: "in_use" }).where(eq(s.vehicles.id, a.vehicleId!)).run();
  if (status === "cancelled" && a.allocationId) ctx.db.update(s.orderAllocations).set({ status: "accepted" }).where(eq(s.orderAllocations.id, a.allocationId)).run();
  if (status === "delayed") {
    ctx.db.insert(s.exceptions).values({
      id: nextId(ctx.db, PREFIX.exception), title: `Collection ${id} delayed`, category: "collection", severity: "medium", relatedType: "collection_assignment", relatedId: id,
      description: note || `Collection scheduled ${a.scheduledDate} ${a.scheduledTime} has been marked delayed.`, evidence: { farmer: a.farmerId, order: a.orderId, scheduled: `${a.scheduledDate} ${a.scheduledTime}` },
      createdAt: ctx.now, status: "open", source: "system", ruleKey: "collection_delayed",
    }).run();
    notify(ctx, "collection_delayed", `Collection ${id} delayed`, { link: `/dispatch?assignment=${id}`, severity: "warning" });
  }
}

export interface CompletionInput {
  assignmentId: string;
  arrivalAt: string;
  completedAt: string;
  grossKg: number;
  tareKg: number;
  rejectedKg: number;
  moisturePct?: number | null;
  inspection?: s.InspectionResult[];
  farmerConfirmed: boolean;
  notes?: string | null;
  inspector?: string;
}

/**
 * Completes a field collection:
 * collection record → quality inspection → inventory lot (+ stock movement) →
 * farmer ledger supply credit (accepted qty × agreed rate) → allocation & order progress →
 * rule-based exceptions (weight discrepancy, missing confirmation).
 */
export function completeCollection(ctx: Ctx, input: CompletionInput) {
  const a = ctx.db.select().from(s.collectionAssignments).where(eq(s.collectionAssignments.id, input.assignmentId)).get();
  assert(a, "Assignment not found");
  assert(!["completed", "cancelled"].includes(a.status), `Assignment is already ${a.status}`);
  assert(input.completedAt >= input.arrivalAt, "Completion time cannot be before arrival time");
  assert(input.grossKg > 0 && input.tareKg >= 0, "Weights must be positive");
  const netKg = round(input.grossKg - input.tareKg);
  assert(netKg > 0, "Net weight must be greater than zero (gross − tare)");
  assert(input.rejectedKg >= 0 && input.rejectedKg <= netKg, "Rejected quantity must be between 0 and net weight");
  const acceptedKg = round(netKg - input.rejectedKg);
  const order = getOrder(ctx, a.orderId);
  const alloc = a.allocationId ? ctx.db.select().from(s.orderAllocations).where(eq(s.orderAllocations.id, a.allocationId)).get() : undefined;
  const rate = alloc?.agreedRate ?? order.targetRate;
  const qualityStatus = acceptedKg === 0 ? "rejected" : input.rejectedKg > 0 ? "partial" : "accepted";

  const colId = nextId(ctx.db, PREFIX.collection);
  const receiptNo = nextId(ctx.db, PREFIX.receipt, 5);
  ctx.db.insert(s.collectionRecords).values({
    id: colId, assignmentId: a.id, orderId: a.orderId, farmerId: a.farmerId, materialTypeId: order.materialTypeId,
    arrivalAt: input.arrivalAt, completedAt: input.completedAt, expectedQtyKg: a.expectedQtyKg,
    grossKg: input.grossKg, tareKg: input.tareKg, netKg, acceptedKg, rejectedKg: input.rejectedKg,
    moisturePct: input.moisturePct ?? null, qualityStatus, farmerConfirmed: input.farmerConfirmed, agreedRate: rate,
    notes: input.notes ?? null, receiptNo, isDemo: ctx.actorType === "system",
  }).run();

  let lotId: string | null = null;
  if (acceptedKg > 0) {
    lotId = nextId(ctx.db, PREFIX.lot);
    ctx.db.insert(s.inventoryLots).values({
      id: lotId, materialTypeId: order.materialTypeId, collectionId: colId, farmerId: a.farmerId, orderId: a.orderId,
      receivedKg: acceptedKg, availableKg: acceptedKg, reservedKg: 0, consumedKg: 0, adjustedKg: 0, unitCost: rate,
      receivedAt: input.completedAt, status: "available", isDemo: ctx.actorType === "system",
    }).run();
    ctx.db.insert(s.stockMovements).values({ id: nextId(ctx.db, PREFIX.movement, 5), lotType: "raw", lotId, type: "receipt", qty: acceptedKg, refType: "collection", refId: colId, reason: "Collection accepted", actor: ctx.actor, at: input.completedAt }).run();
  }

  const results = input.inspection ?? (input.moisturePct != null ? [{ parameter: "Moisture", value: input.moisturePct, unit: "%", pass: input.moisturePct <= 25 }] : []);
  ctx.db.insert(s.qualityInspections).values({
    id: nextId(ctx.db, PREFIX.inspection), collectionId: colId, lotId, materialTypeId: order.materialTypeId, results,
    result: qualityStatus === "accepted" ? "pass" : qualityStatus === "partial" ? "conditional" : "fail",
    inspector: input.inspector ?? ctx.actor, notes: input.notes ?? null, inspectedAt: input.completedAt,
  }).run();

  if (acceptedKg > 0) {
    ctx.db.insert(s.farmerLedger).values({
      id: nextId(ctx.db, PREFIX.ledger, 5), farmerId: a.farmerId, type: "supply_credit", collectionId: colId, orderId: a.orderId,
      amount: supplyValue(acceptedKg, rate), direction: "credit", date: input.completedAt.slice(0, 10), status: "approved",
      reference: receiptNo, note: `${acceptedKg} kg × ₹${rate}/kg`,
    }).run();
  }

  ctx.db.update(s.collectionAssignments).set({ status: "completed" }).where(eq(s.collectionAssignments.id, a.id)).run();
  if (a.vehicleId) ctx.db.update(s.vehicles).set({ status: "available" }).where(eq(s.vehicles.id, a.vehicleId)).run();
  if (alloc) {
    ctx.db.update(s.orderAllocations).set({ deliveredQtyKg: round(alloc.deliveredQtyKg + acceptedKg), status: "collected" }).where(eq(s.orderAllocations.id, alloc.id)).run();
  }

  // Rule-based exceptions
  const dev = Math.abs(netKg - a.expectedQtyKg) / a.expectedQtyKg;
  if (dev > 0.15) {
    ctx.db.insert(s.exceptions).values({
      id: nextId(ctx.db, PREFIX.exception), title: `Weight discrepancy on ${colId}`, category: "collection", severity: dev > 0.3 ? "high" : "medium",
      relatedType: "collection", relatedId: colId, description: `Actual net weight ${netKg} kg differs from expected ${a.expectedQtyKg} kg by ${round(dev * 100, 1)}%.`,
      evidence: { expectedKg: a.expectedQtyKg, netKg, deviationPct: round(dev * 100, 1) }, createdAt: input.completedAt, status: "open", source: "system", ruleKey: "weight_discrepancy",
    }).run();
  }
  if (!input.farmerConfirmed) {
    ctx.db.insert(s.exceptions).values({
      id: nextId(ctx.db, PREFIX.exception), title: `Missing farmer confirmation on ${colId}`, category: "collection", severity: "low",
      relatedType: "collection", relatedId: colId, description: "Farmer has not confirmed the collected quantity. Payment should wait for confirmation.",
      evidence: { receipt: receiptNo }, createdAt: input.completedAt, status: "open", source: "system", ruleKey: "missing_confirmation",
    }).run();
  }

  audit(ctx, "collection.complete", "collection", colId, null, { assignmentId: a.id, netKg, acceptedKg, rejectedKg: input.rejectedKg, rate, lotId });
  event(ctx, "collection_completed", `Biomass collection completed: ${round(acceptedKg / 1000, 2)} t accepted`, `${a.farmerId} · receipt ${receiptNo}`, `/collections/${colId}`);
  if (["sent_to_farmer", "accepted"].includes(order.status)) setOrderStatus(ctx, order.id, "scheduled", "Collection dispatched");
  recomputeOrderStatus(ctx, order.id);
  return { id: colId, lotId, receiptNo, acceptedKg, netKg };
}

export function confirmCollection(ctx: Ctx, collectionId: string) {
  const c = ctx.db.select().from(s.collectionRecords).where(eq(s.collectionRecords.id, collectionId)).get();
  assert(c, "Collection not found");
  ctx.db.update(s.collectionRecords).set({ farmerConfirmed: true }).where(eq(s.collectionRecords.id, collectionId)).run();
  audit(ctx, "collection.confirm", "collection", collectionId, { farmerConfirmed: c.farmerConfirmed }, { farmerConfirmed: true });
}
