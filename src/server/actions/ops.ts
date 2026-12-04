"use server";
/**
 * Server actions for every business module. Each one: authenticates, checks the role permission,
 * validates with the shared Zod schema, then runs the domain service inside a transaction.
 */
import { z } from "zod";
import { eq } from "drizzle-orm";
import * as s from "@/db/schema";
import { runAction } from "../action";
import { audit, DomainError, getSetting } from "../core";
import * as F from "../services/farmers";
import * as P from "../services/procurement";
import * as FL from "../services/field";
import * as PR from "../services/production";
import * as C from "../services/commerce";
import { decideApproval, requestApproval } from "../services/approvals";
import { APPROVAL_PERMISSION, can } from "@/lib/rbac";
import { VILLAGES } from "@/lib/geo";
import * as V from "@/lib/schemas";

const geo = (village: string) => VILLAGES.find((v) => v.name === village);

// ───────── Farmers ─────────
export async function createFarmerAction(input: unknown) {
  return runAction("farmers:write", V.FarmerSchema, input, (ctx, d) => {
    const g = geo(d.village);
    const { allowDuplicate, ...rest } = d;
    return F.createFarmer(ctx, { ...rest, lat: g ? g.lat + (Math.random() - 0.5) * 0.01 : null, lng: g ? g.lng + (Math.random() - 0.5) * 0.01 : null }, { allowDuplicate });
  }, { message: "Farmer registered" });
}
export async function checkDuplicateAction(input: unknown) {
  return runAction("farmers:view", z.object({ phone: z.string(), email: z.string().optional().nullable() }), input, (ctx, d) => F.findDuplicates(ctx, d));
}
export async function updateFarmerAction(input: unknown) {
  return runAction("farmers:write", V.FarmerUpdateSchema, input, (ctx, { id, allowDuplicate: _a, ...patch }) => { void _a; return F.updateFarmer(ctx, id, patch); }, { message: "Farmer updated" });
}
export async function createFarmAction(input: unknown) {
  return runAction("farmers:write", V.FarmSchema, input, (ctx, d) => {
    const g = geo(d.village);
    return F.createFarm(ctx, { ...d, lat: g?.lat ?? 11.3, lng: g?.lng ?? 77.7 });
  }, { message: "Farm added" });
}
export async function searchRegistryAction(input: unknown) {
  return runAction("land:view", V.RegistrySearchSchema, input, (ctx, d) => F.searchRegistry(ctx, { district: d.district ?? undefined, taluk: d.taluk ?? undefined, village: d.village ?? undefined, surveyNumber: d.surveyNumber ?? undefined, holderName: d.holderName ?? undefined }));
}
export async function linkParcelAction(input: unknown) {
  return runAction("land:write", V.ParcelSchema, input, (ctx, d) => F.linkParcel(ctx, d), { message: "Land parcel linked" });
}
export async function setParcelVerificationAction(input: unknown) {
  return runAction("land:verify", z.object({ id: V.id, status: z.enum(["admin_verified", "pending_verification", "match_not_found", "mock_registry_match", "farmer_declared"]), farmerConfirmed: z.boolean().optional() }), input,
    (ctx, d) => F.setParcelVerification(ctx, d.id, d.status, d.farmerConfirmed), { message: "Verification status updated" });
}
export async function addCropAction(input: unknown) {
  return runAction("farmers:write", V.CropSchema, input, (ctx, d) => F.addCrop(ctx, d), { message: "Crop record added" });
}
export async function markCallReviewedAction(input: unknown) {
  return runAction("calls:write", z.object({ id: V.id }), input, (ctx, d) => F.markCallReviewed(ctx, d.id), { message: "Call marked as reviewed" });
}

// ───────── Procurement & contracts ─────────
export async function createOrderAction(input: unknown) {
  return runAction("procurement:write", V.OrderSchema, input, (ctx, d) => P.createOrder(ctx, { ...d, status: "draft" }), { message: "Procurement order created" });
}
export async function addAllocationAction(input: unknown) {
  return runAction("procurement:write", V.AllocationSchema, input, (ctx, d) => P.addAllocation(ctx, d), { message: "Farmer allocation added" });
}
export async function sendOrderAction(input: unknown) {
  return runAction("procurement:write", z.object({ id: V.id }), input, (ctx, d) => P.sendOrderToFarmers(ctx, d.id), { message: "Order sent to farmers" });
}
export async function submitOrderForApprovalAction(input: unknown) {
  return runAction("procurement:write", z.object({ id: V.id }), input, (ctx, d) => {
    const o = P.getOrder(ctx, d.id);
    if (!["draft", "proposed"].includes(o.status)) throw new DomainError(`Only draft or proposed orders can be submitted (currently ${o.status})`);
    const allocs = ctx.db.select().from(s.orderAllocations).where(eq(s.orderAllocations.orderId, o.id)).all().filter((a) => a.status === "proposed");
    if (!allocs.length) throw new DomainError("Add at least one farmer allocation first");
    const total = allocs.reduce((a, x) => a + x.allocatedQtyKg, 0);
    P.setOrderStatus(ctx, o.id, "awaiting_approval", "Submitted for approval");
    return requestApproval(ctx, {
      actionType: "order_dispatch", title: `Send ${o.id} (${(o.requiredQtyKg / 1000).toFixed(1)} t) to ${allocs.length} farmer(s)`, relatedType: "procurement_order", relatedId: o.id, payload: { orderId: o.id },
      supporting: [{ label: "Allocated", value: `${(total / 1000).toFixed(2)} t of ${(o.requiredQtyKg / 1000).toFixed(2)} t` }, { label: "Target rate", value: `₹${o.targetRate}/kg` }, { label: "Required by", value: o.requiredDate }],
    });
  }, { message: "Submitted for approval" });
}
export async function updateAllocationAction(input: unknown) {
  return runAction(["procurement:write", "dispatch:write"], V.AllocationUpdateSchema, input, (ctx, d) =>
    P.updateAllocation(ctx, d.id, d.action, { acceptedQtyKg: d.acceptedQtyKg ?? undefined, estCollectionDate: d.estCollectionDate ?? undefined, note: d.note ?? undefined }), { message: "Allocation updated" });
}
export async function setOrderStatusAction(input: unknown) {
  return runAction("procurement:write", z.object({ id: V.id, status: z.enum(["quality_checked", "completed"]), note: V.optStr }), input, (ctx, d) => P.setOrderStatus(ctx, d.id, d.status, d.note ?? undefined), { message: "Order status updated" });
}
export async function cancelOrderAction(input: unknown) {
  return runAction("procurement:write", z.object({ id: V.id, reason: V.reason }), input, (ctx, d) => P.cancelOrder(ctx, d.id, d.reason), { message: "Order cancelled" });
}
export async function createContractAction(input: unknown) {
  return runAction("contracts:write", V.ContractSchema, input, (ctx, { moisturePenalty, ...d }) =>
    P.createContract(ctx, { ...d, qualityAdjustments: moisturePenalty ? [{ parameter: "Moisture", condition: "> 15%", adjustmentPerKg: -moisturePenalty }] : [] }), { message: "Contract created" });
}
export async function changeContractRateAction(input: unknown) {
  return runAction("pricing:approve", V.RateChangeSchema, input, (ctx, d) => P.changeContractRate(ctx, d.contractId, d.newRate, d.reason), { message: "Contract rate changed and recorded in price history" });
}
export async function setContractStatusAction(input: unknown) {
  return runAction("contracts:write", z.object({ id: V.id, status: z.enum(["active", "terminated", "expired"]) }), input, (ctx, d) => P.setContractStatus(ctx, d.id, d.status), { message: "Contract updated" });
}
export async function publishRateAction(input: unknown) {
  return runAction("pricing:approve", V.RateSchema, input, (ctx, { reason, ...d }) => P.publishRate(ctx, d, reason), { message: "Official rate published" });
}

export async function proposePriceChangeAction(input: unknown) {
  return runAction(["contracts:write", "pricing:approve"], z.object({ materialTypeId: V.id, material: z.string(), currentRate: z.number(), suggested: V.posNum("Suggested rate"), steps: z.array(z.object({ label: z.string(), value: z.number() })), reason: V.reason }), input, (ctx, d) =>
    requestApproval(ctx, {
      actionType: "price_change", title: `Change ${d.material} official rate ₹${d.currentRate.toFixed(2)} → ₹${d.suggested.toFixed(2)}/kg`, relatedType: "material", relatedId: d.materialTypeId,
      payload: { rate: { materialTypeId: d.materialTypeId, baseRate: d.suggested, qualityAdj: 0, transportAdj: 0, effectiveDate: ctx.now.slice(0, 10) }, reason: d.reason },
      supporting: d.steps.map((x) => ({ label: x.label, value: `₹${x.value.toFixed(2)}` })),
    }), { message: "Price suggestion sent for approval — it does not apply until approved" });
}

// ───────── Operators, vehicles, dispatch, collections ─────────
export async function createOperatorAction(input: unknown) {
  return runAction("operators:write", V.OperatorSchema, input, (ctx, d) =>
    FL.createOperator(ctx, { name: d.name, phone: d.phone, location: d.location, status: d.status, roles: [...(d.field ? ["field" as const] : []), ...(d.machine ? ["machine" as const] : [])], skills: d.skills ? d.skills.split(",").map((x) => x.trim()).filter(Boolean) : [] }), { message: "Operator added" });
}
export async function updateOperatorAction(input: unknown) {
  return runAction("operators:write", z.object({ id: V.id, status: z.enum(["active", "on_leave", "inactive"]).optional(), location: V.optStr }), input, (ctx, d) =>
    FL.updateOperator(ctx, d.id, { ...(d.status ? { status: d.status } : {}), ...(d.location ? { location: d.location } : {}) }), { message: "Operator updated" });
}
export async function createVehicleAction(input: unknown) {
  return runAction("operators:write", V.VehicleSchema, input, (ctx, d) => FL.createVehicle(ctx, d), { message: "Vehicle added" });
}
export async function setVehicleStatusAction(input: unknown) {
  return runAction("operators:write", z.object({ id: V.id, status: z.enum(["available", "in_use", "maintenance"]) }), input, (ctx, d) => FL.setVehicleStatus(ctx, d.id, d.status), { message: "Vehicle status updated" });
}
export async function createAssignmentAction(input: unknown) {
  return runAction("dispatch:write", V.AssignmentSchema, input, (ctx, d) => FL.createAssignment(ctx, d), { message: "Collection assigned" });
}
export async function setAssignmentStatusAction(input: unknown) {
  return runAction("dispatch:write", z.object({ id: V.id, status: z.enum(["in_progress", "delayed", "cancelled", "scheduled"]), note: V.optStr }), input, (ctx, d) => FL.setAssignmentStatus(ctx, d.id, d.status, d.note ?? undefined), { message: "Assignment updated" });
}
export async function completeCollectionAction(input: unknown) {
  return runAction("dispatch:write", V.CompletionSchema, input, (ctx, d, u) => {
    const a = ctx.db.select().from(s.collectionAssignments).where(eq(s.collectionAssignments.id, d.assignmentId)).get();
    if (!a) throw new DomainError("Assignment not found");
    const net = d.grossKg - d.tareKg;
    const thresholds = getSetting(ctx.db, "thresholds", { maxMoisturePct: 18 }) as { maxMoisturePct?: number };
    const maxM = thresholds.maxMoisturePct ?? 18;
    return FL.completeCollection(ctx, {
      assignmentId: d.assignmentId, arrivalAt: new Date(d.arrivalAt).toISOString(), completedAt: new Date(d.completedAt).toISOString(), grossKg: d.grossKg, tareKg: d.tareKg, rejectedKg: d.rejectedKg,
      moisturePct: d.moisturePct, farmerConfirmed: d.farmerConfirmed, notes: d.notes ?? null, inspector: u.name,
      inspection: [
        { parameter: "Moisture", value: d.moisturePct, unit: "%", pass: d.moisturePct == null ? null : d.moisturePct <= maxM },
        { parameter: "Foreign matter", value: d.foreignMatterPct, unit: "%", pass: d.foreignMatterPct == null ? null : d.foreignMatterPct <= 5 },
        { parameter: "Net weight", value: Math.round(net), unit: "kg", pass: true },
      ],
    });
  }, { message: "Collection completed — receipt, inventory lot and farmer credit created" });
}
export async function confirmCollectionAction(input: unknown) {
  return runAction("dispatch:write", z.object({ id: V.id }), input, (ctx, d) => FL.confirmCollection(ctx, d.id), { message: "Farmer confirmation recorded" });
}

// ───────── Inventory & production ─────────
export async function adjustLotAction(input: unknown) {
  return runAction("inventory:adjust", V.LotAdjustSchema, input, (ctx, d) => PR.adjustLot(ctx, d.lotId, d.deltaKg, d.reason), { message: "Inventory adjusted (audited)" });
}
export async function createMachineAction(input: unknown) {
  return runAction("production:write", V.MachineSchema, input, (ctx, d) => PR.createMachine(ctx, { ...d, status: "idle", operatingHours: 0, lastServiceHours: 0 }), { message: "Machine added" });
}
export async function setMachineStatusAction(input: unknown) {
  return runAction("production:write", V.MachineStatusSchema, input, (ctx, d) => PR.setMachineStatus(ctx, d.machineId, d.status, d.reason ?? undefined), { message: "Machine status updated" });
}
export async function addSensorAction(input: unknown) {
  return runAction("production:write", V.SensorSchema, input, (ctx, d) => PR.addSensor(ctx, d), { message: "Sensor configured (simulated feed)" });
}
export async function simulateReadingAction(input: unknown) {
  return runAction("production:write", z.object({ sensorId: V.id, value: z.coerce.number() }), input, (ctx, d) => PR.recordReading(ctx, d.sensorId, d.value, ctx.now), { message: "Simulated reading recorded" });
}
export async function createShiftAction(input: unknown) {
  return runAction("production:write", V.ShiftSchema, input, (ctx, d) => PR.createShift(ctx, d), { message: "Shift scheduled" });
}
export async function updateShiftAction(input: unknown) {
  return runAction("production:write", V.ShiftUpdateSchema, input, (ctx, { id, ...p }) => PR.updateShift(ctx, id, Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined))), { message: "Shift updated" });
}
export async function createBatchAction(input: unknown) {
  return runAction("production:write", V.BatchSchema, input, (ctx, d) => PR.createBatch(ctx, { ...d, startAt: new Date(d.startAt).toISOString() }), { message: "Production batch created; inventory reserved" });
}
export async function startBatchAction(input: unknown) {
  return runAction("production:write", z.object({ id: V.id }), input, (ctx, d) => PR.startBatch(ctx, d.id, ctx.now), { message: "Batch started" });
}
export async function completeBatchAction(input: unknown) {
  return runAction("production:write", V.BatchCompleteSchema, input, (ctx, { batchId, endAt, outputQty, notes, ...costs }) =>
    PR.completeBatch(ctx, batchId, { endAt: new Date(endAt).toISOString(), outputQty, notes, costs }), { message: "Batch completed — product lot created" });
}
export async function updateBatchCostsAction(input: unknown) {
  return runAction(["production:write", "finance:write"], V.BatchCostSchema.extend({ batchId: V.id }), input, (ctx, { batchId, ...costs }) => PR.updateBatchCosts(ctx, batchId, costs), { message: "Batch costs updated; product lot re-priced" });
}
export async function cancelBatchAction(input: unknown) {
  return runAction("production:write", z.object({ id: V.id, reason: V.reason }), input, (ctx, d) => PR.cancelBatch(ctx, d.id, d.reason), { message: "Batch cancelled; reserved inventory released" });
}
export async function scheduleMaintenanceAction(input: unknown) {
  return runAction("maintenance:write", V.MaintenanceSchema, input, (ctx, d) => PR.scheduleMaintenance(ctx, { ...d, status: "scheduled", source: "manual" }), { message: "Maintenance scheduled" });
}
export async function completeMaintenanceAction(input: unknown) {
  return runAction("maintenance:write", V.MaintenanceCompleteSchema, input, (ctx, { id, partId, partQty, ...d }) =>
    PR.completeMaintenance(ctx, id, { ...d, partsUsed: partId && partQty ? [{ partId, qty: partQty }] : [] }), { message: "Maintenance completed; service baseline reset" });
}
export async function adjustSpareAction(input: unknown) {
  return runAction("maintenance:write", V.SpareAdjustSchema, input, (ctx, d) => PR.adjustSparePart(ctx, d.partId, d.delta, d.reason), { message: "Spare stock updated" });
}

// ───────── Products, sales, finance ─────────
export async function createProductAction(input: unknown) {
  return runAction("products:write", V.ProductSchema, input, (ctx, d) => C.createProduct(ctx, d), { message: "Product created" });
}
export async function updateProductAction(input: unknown) {
  return runAction("products:write", V.ProductSchema.partial().extend({ id: V.id }), input, (ctx, { id, ...p }) => C.updateProduct(ctx, id, p), { message: "Product updated" });
}
export async function createBuyerAction(input: unknown) {
  return runAction("sales:write", V.BuyerSchema, input, (ctx, d) => C.createBuyer(ctx, d), { message: "Buyer added" });
}
export async function createSalesOrderAction(input: unknown) {
  return runAction("sales:write", V.SalesOrderSchema, input, (ctx, d) => C.createSalesOrder(ctx, d), { message: "Sales order created; finished stock allocated" });
}
export async function setSalesOrderStatusAction(input: unknown) {
  return runAction("sales:write", z.object({ id: V.id, status: z.enum(["confirmed", "dispatched", "delivered", "cancelled"]) }), input, (ctx, d) => C.setSalesOrderStatus(ctx, d.id, d.status), { message: "Sales order updated" });
}
export async function invoiceSalesOrderAction(input: unknown) {
  return runAction(["sales:write", "finance:write"], z.object({ id: V.id }), input, (ctx, d) => C.invoiceSalesOrder(ctx, d.id), { message: "Invoice issued" });
}
export async function recordBuyerPaymentAction(input: unknown) {
  return runAction("finance:write", V.BuyerPaymentSchema, input, (ctx, d) => C.recordBuyerPayment(ctx, { ...d, reference: d.reference ?? undefined }), { message: "Buyer payment recorded" });
}
export async function recordFarmerPaymentAction(input: unknown) {
  return runAction("finance:write", V.FarmerPaymentSchema, input, (ctx, d) => C.recordFarmerPayment(ctx, { ...d, reference: d.reference ?? undefined, note: d.note ?? undefined }), { message: "Farmer payment recorded" });
}
export async function requestAdjustmentAction(input: unknown) {
  return runAction(["finance:write", "quality:write"], V.AdjustmentSchema, input, (ctx, d, u) => {
    const r = C.requestAdjustment(ctx, d);
    return r ?? { requestedBy: u.name };
  }, { message: "Adjustment submitted for approval" });
}
export async function decideAdjustmentAction(input: unknown) {
  return runAction("finance:write", z.object({ id: V.id, approve: z.boolean() }), input, (ctx, d) => C.decideAdjustment(ctx, d.id, d.approve), { message: "Adjustment decision recorded" });
}
export async function recordExpenseAction(input: unknown) {
  return runAction("finance:write", V.ExpenseSchema, input, (ctx, d) => C.recordExpense(ctx, d), { message: "Expense recorded" });
}
export async function reconcilePaymentAction(input: unknown) {
  return runAction("finance:write", z.object({ id: V.id, salesOrderId: V.optStr, note: V.reason }), input, (ctx, d) => {
    const p = ctx.db.select().from(s.payments).where(eq(s.payments.id, d.id)).get();
    if (!p) throw new DomainError("Payment not found");
    if (p.reconciled) throw new DomainError("Payment is already reconciled");
    ctx.db.update(s.payments).set({ reconciled: true, salesOrderId: d.salesOrderId ?? p.salesOrderId }).where(eq(s.payments.id, d.id)).run();
    audit(ctx, "payment.reconcile", "payment", d.id, { reconciled: false, salesOrderId: p.salesOrderId }, { reconciled: true, salesOrderId: d.salesOrderId ?? p.salesOrderId }, d.note);
    return { id: d.id };
  }, { message: "Payment reconciled" });
}

// ───────── Exceptions & approvals ─────────
export async function createExceptionAction(input: unknown) {
  return runAction("exceptions:write", V.ExceptionSchema, input, (ctx, d) => C.createException(ctx, { ...d, source: "admin", status: "open" }), { message: "Exception opened" });
}
export async function updateExceptionAction(input: unknown) {
  return runAction("exceptions:write", V.ExceptionUpdateSchema, input, (ctx, { id, confirmed, ...patch }, u) => {
    if (patch.status && ["closed"].includes(patch.status) && !can(u.role, "exceptions:close")) throw new DomainError("Your role may resolve but not close exceptions");
    const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    return C.updateException(ctx, id, clean, { confirmed });
  }, { message: "Exception updated" });
}
export async function commentExceptionAction(input: unknown) {
  return runAction("exceptions:write", z.object({ id: V.id, body: V.reqStr("Comment") }), input, (ctx, d) => C.commentException(ctx, d.id, d.body), { message: "Comment added" });
}
export async function promoteDraftExceptionAction(input: unknown) {
  return runAction("exceptions:write", z.object({ id: V.id, discard: z.boolean().default(false) }), input, (ctx, d) => {
    const e = ctx.db.select().from(s.exceptions).where(eq(s.exceptions.id, d.id)).get();
    if (!e || e.status !== "draft") throw new DomainError("Only draft exceptions can be confirmed or discarded");
    ctx.db.update(s.exceptions).set({ status: d.discard ? "closed" : "open", resolutionNotes: d.discard ? "Draft discarded by administrator" : null }).where(eq(s.exceptions.id, d.id)).run();
  }, { message: "Draft exception processed" });
}
export async function decideApprovalAction(input: unknown) {
  return runAction("approvals:decide", V.ApprovalDecisionSchema, input, (ctx, d, u) => {
    const a = ctx.db.select().from(s.approvals).where(eq(s.approvals.id, d.id)).get();
    if (!a) throw new DomainError("Approval not found");
    const need = APPROVAL_PERMISSION[a.actionType];
    if (need && !can(u.role, need)) throw new DomainError(`Your role cannot decide ${a.actionType.replace(/_/g, " ")} approvals`);
    return decideApproval(ctx, d.id, d.decision, d.notes ?? undefined);
  }, { message: "Decision recorded" });
}
