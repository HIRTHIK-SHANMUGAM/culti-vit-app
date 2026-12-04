import "server-only";
import * as s from "@/db/schema";
import { haversineKm, PLANT } from "@/lib/geo";
import { addDays } from "@/lib/utils";
import { assert, type Ctx, type Tx } from "../core";
import { requestApproval } from "../services/approvals";
import { agentCtx, kg, logActivity } from "./runtime";

export interface DispatchRow { allocationId: string; orderId: string; farmerId: string; farmer: string; village: string; farmId: string | null; qtyKg: number; distanceKm: number; time: string; operatorId: string; operator: string; vehicleId: string; vehicle: string; capacityKg: number }
export interface DispatchPlan { date: string; rows: DispatchRow[]; unassigned: { farmer: string; qtyKg: number; reason: string }[]; notes: string[] }

const SLOTS = ["07:30", "10:00", "13:00", "15:30"];
const ACTIVE_ASSIGNMENT = ["scheduled", "in_progress", "delayed"];

/**
 * Dispatch Agent (SIMULATED, rule-based): pairs accepted-but-unscheduled allocations with active field operators and
 * suitable vehicles, farthest farms first so the longest trips start early. It avoids operator and vehicle clashes and
 * never exceeds vehicle capacity. Assignments are created only after an administrator approves.
 */
export function planDispatch(db: Tx, date: string): DispatchPlan {
  const allocs = db.select().from(s.orderAllocations).all().filter((a) => a.status === "accepted");
  const orders = new Map(db.select().from(s.procurementOrders).all().map((o) => [o.id, o]));
  const farmers = new Map(db.select().from(s.farmers).all().map((f) => [f.id, f]));
  const assignments = db.select().from(s.collectionAssignments).all().filter((a) => ACTIVE_ASSIGNMENT.includes(a.status));
  const operators = db.select().from(s.operators).all().filter((o) => o.status === "active" && o.roles.includes("field"));
  const vehicles = db.select().from(s.vehicles).all().filter((v) => v.status !== "maintenance");
  const notes: string[] = [];
  const unassigned: DispatchPlan["unassigned"] = [];

  const open = allocs.filter((a) => {
    const o = orders.get(a.orderId);
    return o && !["completed", "cancelled", "draft", "awaiting_approval"].includes(o.status) && !assignments.some((x) => x.allocationId === a.id) && (a.estCollectionDate ?? date) <= date;
  }).map((a) => {
    const f = farmers.get(a.farmerId)!;
    const d = f.lat != null && f.lng != null ? haversineKm(PLANT, { lat: f.lat, lng: f.lng }) : 0;
    return { a, f, qty: a.acceptedQtyKg || a.allocatedQtyKg, d };
  }).sort((x, y) => y.d - x.d);

  const taken: { op: string; veh: string; time: string }[] = assignments.filter((x) => x.scheduledDate === date).map((x) => ({ op: x.operatorId ?? "", veh: x.vehicleId ?? "", time: x.scheduledTime }));
  const load = new Map<string, number>(operators.map((o) => [o.id, assignments.filter((x) => x.operatorId === o.id && x.scheduledDate === date).length]));
  const rows: DispatchRow[] = [];
  open.forEach(({ a, f, qty, d }, i) => {
    const time = SLOTS[Math.min(i, SLOTS.length - 1)];
    const ops = operators.filter((o) => !taken.some((t) => t.op === o.id && t.time === time)).sort((p, q) => (load.get(p.id) ?? 0) - (load.get(q.id) ?? 0));
    const vs = vehicles.filter((v) => v.capacityKg >= qty && !taken.some((t) => t.veh === v.id && t.time === time)).sort((p, q) => p.capacityKg - q.capacityKg);
    if (!ops.length) return unassigned.push({ farmer: f.fullName, qtyKg: qty, reason: "No free field operator at that time" });
    if (!vs.length) return unassigned.push({ farmer: f.fullName, qtyKg: qty, reason: `No vehicle with capacity ≥ ${kg(qty)}` });
    const op = ops[0], v = vs[0];
    taken.push({ op: op.id, veh: v.id, time });
    load.set(op.id, (load.get(op.id) ?? 0) + 1);
    rows.push({ allocationId: a.id, orderId: a.orderId, farmerId: f.id, farmer: f.fullName, village: f.village, farmId: a.farmId, qtyKg: qty, distanceKm: Math.round(d * 10) / 10, time, operatorId: op.id, operator: op.name, vehicleId: v.id, vehicle: v.regNumber, capacityKg: v.capacityKg });
  });
  if (!open.length) notes.push("No accepted allocations are waiting for assignment.");
  notes.push("Operators on leave, vehicles under maintenance and double-bookings were excluded.", "Smallest vehicle that fits each load is used so larger trucks stay free.");
  return { date, rows, unassigned, notes };
}

export function submitDispatchPlan(ctx: Ctx, date: string) {
  assert(date >= ctx.now.slice(0, 10), "Date cannot be in the past");
  const plan = planDispatch(ctx.db, date);
  assert(plan.rows.length > 0, "Nothing to dispatch — no accepted allocations are waiting");
  const a = agentCtx(ctx, "dispatch");
  const apr = requestApproval(a, {
    actionType: "dispatch_assignments", agentKey: "dispatch", title: `Schedule ${plan.rows.length} collection${plan.rows.length > 1 ? "s" : ""} for ${date}`, relatedType: "dispatch", relatedId: date,
    payload: { assignments: plan.rows.map((r) => ({ orderId: r.orderId, allocationId: r.allocationId, farmerId: r.farmerId, farmId: r.farmId, operatorId: r.operatorId, vehicleId: r.vehicleId, scheduledDate: date, scheduledTime: r.time, expectedQtyKg: r.qtyKg, destination: PLANT.name })) },
    supporting: plan.rows.map((r) => ({ label: `${r.time} · ${r.farmer}`, value: `${kg(r.qtyKg)} · ${r.operator} · ${r.vehicle}` })),
  });
  logActivity(a, "dispatch", `Drafted ${plan.rows.length} assignments for ${date}`, { related: ["dispatch", date], result: `${plan.rows.length} assignments, ${plan.unassigned.length} unassigned; awaiting approval`, status: "waiting_approval", approvalId: apr.id });
  return { approvalId: apr.id, plan };
}

export const tomorrow = (today: string) => addDays(today, 1);
