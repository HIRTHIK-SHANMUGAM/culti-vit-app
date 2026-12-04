import { and, eq, inArray } from "drizzle-orm";
import * as s from "@/db/schema";
import { batchCost, depreciationPerHour, maintenanceRatePerHour, sum } from "@/lib/calc";
import { assert, audit, event, nextId, notify, PREFIX, round, type Ctx, type Tx } from "../core";

const hoursBetween = (a: string, b: string) => Math.max(0, (new Date(b).getTime() - new Date(a).getTime()) / 3_600_000);

// ───────────────────────── Inventory ───────────────────────────────
export function adjustLot(ctx: Ctx, lotId: string, deltaKg: number, reason: string) {
  assert(reason?.trim().length >= 5, "A stock adjustment requires a reason (min. 5 characters)");
  assert(deltaKg !== 0, "Adjustment quantity cannot be zero");
  const l = ctx.db.select().from(s.inventoryLots).where(eq(s.inventoryLots.id, lotId)).get();
  assert(l, "Lot not found");
  const available = round(l.availableKg + deltaKg);
  assert(available >= 0, `Adjustment would make available stock negative (available ${l.availableKg} kg)`);
  ctx.db.update(s.inventoryLots).set({ availableKg: available, adjustedKg: round(l.adjustedKg + deltaKg), status: available === 0 && l.reservedKg === 0 ? "depleted" : l.status === "depleted" ? "available" : l.status }).where(eq(s.inventoryLots.id, lotId)).run();
  ctx.db.insert(s.stockMovements).values({ id: nextId(ctx.db, PREFIX.movement, 5), lotType: "raw", lotId, type: "adjust", qty: deltaKg, refType: "manual", refId: null, reason, actor: ctx.actor, at: ctx.now }).run();
  audit(ctx, "inventory.adjust", "inventory_lot", lotId, { availableKg: l.availableKg }, { availableKg: available }, reason);
  if (Math.abs(deltaKg) > Math.max(100, l.receivedKg * 0.05)) {
    ctx.db.insert(s.exceptions).values({
      id: nextId(ctx.db, PREFIX.exception), title: `Unexpected stock adjustment on ${lotId}`, category: "inventory", severity: "medium", relatedType: "inventory_lot", relatedId: lotId,
      description: `Manual adjustment of ${deltaKg} kg (${round((deltaKg / l.receivedKg) * 100, 1)}% of lot). Reason: ${reason}`, evidence: { deltaKg, receivedKg: l.receivedKg },
      createdAt: ctx.now, status: "open", source: "system", ruleKey: "unexpected_adjustment",
    }).run();
  }
}

// ───────────────────────── Machines & sensors ──────────────────────
export interface MachineInput {
  name: string;
  location: string;
  type: string;
  installedAt: string;
  status?: string;
  operatingHours?: number;
  serviceIntervalHours: number;
  lastServiceHours?: number;
  lastServiceDate?: string | null;
  acquisitionCost: number;
  installationCost: number;
  salvageValue?: number;
  usefulLifeHours: number;
  notes?: string | null;
}
export function createMachine(ctx: Ctx, input: MachineInput) {
  assert(input.usefulLifeHours > 0 && input.serviceIntervalHours > 0, "Useful life and service interval must be positive");
  const id = nextId(ctx.db, PREFIX.machine, 3);
  ctx.db.insert(s.machines).values({ id, ...input, status: input.status ?? "idle", operatingHours: input.operatingHours ?? 0, lastServiceHours: input.lastServiceHours ?? 0, lastServiceDate: input.lastServiceDate ?? null, salvageValue: input.salvageValue ?? 0, depreciationMethod: "straight_line_hours", notes: input.notes ?? null, isDemo: ctx.actorType === "system" }).run();
  audit(ctx, "machine.create", "machine", id, null, { name: input.name, type: input.type });
  return { id };
}

export function setMachineStatus(ctx: Ctx, machineId: string, status: string, reason?: string) {
  const m = ctx.db.select().from(s.machines).where(eq(s.machines.id, machineId)).get();
  assert(m, "Machine not found");
  if (m.status === status) return;
  ctx.db.update(s.machines).set({ status }).where(eq(s.machines.id, machineId)).run();
  audit(ctx, "machine.status", "machine", machineId, { status: m.status }, { status }, reason);
  if (["down", "offline"].includes(status)) {
    ctx.db.insert(s.machineDowntime).values({ id: nextId(ctx.db, PREFIX.downtime), machineId, startAt: ctx.now, endAt: null, reason: reason || status, hours: null }).run();
    ctx.db.insert(s.exceptions).values({
      id: nextId(ctx.db, PREFIX.exception), title: `${m.name} is ${status}`, category: "machinery", severity: status === "down" ? "high" : "medium", relatedType: "machine", relatedId: machineId,
      description: reason || `Machine reported ${status}.`, evidence: { previousStatus: m.status }, createdAt: ctx.now, status: "open", source: "system", ruleKey: "machine_offline",
    }).run();
    event(ctx, "machine_alert", `Machine alert: ${m.name} ${status}`, reason, `/machines/${machineId}`);
    notify(ctx, "machine_alert", `${m.name} ${status}`, { body: reason, link: `/machines/${machineId}`, severity: "critical" });
  } else {
    const open = ctx.db.select().from(s.machineDowntime).where(eq(s.machineDowntime.machineId, machineId)).all().filter((d) => !d.endAt);
    for (const d of open) ctx.db.update(s.machineDowntime).set({ endAt: ctx.now, hours: round(hoursBetween(d.startAt, ctx.now), 1) }).where(eq(s.machineDowntime.id, d.id)).run();
  }
}

export interface SensorInput { machineId: string; type: string; label: string; unit: string; warnMin?: number | null; warnMax?: number | null }
export function addSensor(ctx: Ctx, input: SensorInput) {
  const id = nextId(ctx.db, PREFIX.sensor);
  ctx.db.insert(s.sensors).values({ id, ...input, warnMin: input.warnMin ?? null, warnMax: input.warnMax ?? null, connection: "simulated" }).run();
  audit(ctx, "sensor.configure", "sensor", id, null, { ...input });
  return { id };
}

/** Records a (simulated) sensor reading and applies the configured warning-limit rule. */
export function recordReading(ctx: Ctx, sensorId: string, value: number, at?: string, opts: { raiseException?: boolean } = { raiseException: true }) {
  const sn = ctx.db.select().from(s.sensors).where(eq(s.sensors.id, sensorId)).get();
  assert(sn, "Sensor not found");
  assert(Number.isFinite(value), "Reading must be a number");
  const id = nextId(ctx.db, PREFIX.reading, 6);
  const when = at ?? ctx.now;
  ctx.db.insert(s.sensorReadings).values({ id, sensorId, machineId: sn.machineId, value, recordedAt: when, source: ctx.actorType === "admin" ? "manual_entry" : "simulator", isSimulated: true }).run();
  const breach = (sn.warnMax != null && value > sn.warnMax) || (sn.warnMin != null && value < sn.warnMin);
  if (breach && opts.raiseException !== false) {
    const exists = ctx.db.select().from(s.exceptions).where(and(eq(s.exceptions.ruleKey, `sensor:${sensorId}`), inArray(s.exceptions.status, ["open", "acknowledged", "in_progress", "waiting", "draft"]))).get();
    if (!exists) {
      ctx.db.insert(s.exceptions).values({
        id: nextId(ctx.db, PREFIX.exception), title: `${sn.label} outside warning range on ${sn.machineId}`, category: "machinery", severity: "high", relatedType: "machine", relatedId: sn.machineId,
        description: `SIMULATED reading ${value} ${sn.unit} crossed configured limit (${sn.warnMin ?? "−"} – ${sn.warnMax ?? "−"} ${sn.unit}).`, evidence: { value, warnMin: sn.warnMin, warnMax: sn.warnMax, readingId: id },
        createdAt: when, status: "open", source: "system", ruleKey: `sensor:${sensorId}`,
      }).run();
      notify(ctx, "sensor_warning", `Sensor warning: ${sn.label} (${sn.machineId})`, { body: `${value} ${sn.unit} — simulated`, link: `/machines/${sn.machineId}?tab=sensors`, severity: "warning" });
    }
  }
  return { id, breach };
}

// ───────────────────────── Shifts ──────────────────────────────────
export interface ShiftInput { operatorId: string; machineId: string; date: string; startTime: string; endTime: string; status?: string; issues?: string | null; handoverNotes?: string | null }
export function createShift(ctx: Ctx, input: ShiftInput) {
  const op = ctx.db.select().from(s.operators).where(eq(s.operators.id, input.operatorId)).get();
  assert(op, "Operator not found");
  assert(op.roles.includes("machine"), `${op.name} is not authorised as a machine operator`);
  assert(input.endTime !== input.startTime, "Shift end must differ from start");
  const clash = ctx.db.select().from(s.machineShifts).where(and(eq(s.machineShifts.operatorId, input.operatorId), eq(s.machineShifts.date, input.date))).all().find((x) => x.status !== "missed" && x.startTime === input.startTime);
  assert(!clash, `${op.name} already has shift ${clash?.id} at that time`);
  const id = nextId(ctx.db, PREFIX.shift);
  ctx.db.insert(s.machineShifts).values({ id, ...input, status: input.status ?? "scheduled", issues: input.issues ?? null, handoverNotes: input.handoverNotes ?? null, isDemo: ctx.actorType === "system" }).run();
  audit(ctx, "shift.create", "machine_shift", id, null, { ...input });
  return { id };
}
export function updateShift(ctx: Ctx, id: string, patch: Partial<ShiftInput>) {
  const sh = ctx.db.select().from(s.machineShifts).where(eq(s.machineShifts.id, id)).get();
  assert(sh, "Shift not found");
  ctx.db.update(s.machineShifts).set(patch).where(eq(s.machineShifts.id, id)).run();
  audit(ctx, "shift.update", "machine_shift", id, { status: sh.status }, { ...patch });
}

// ───────────────────────── Production batches ──────────────────────
export interface BatchInput {
  machineId: string;
  operatorId: string;
  productId: string;
  shiftId?: string | null;
  inputs: { lotId: string; qtyKg: number }[];
  startAt: string;
  start?: boolean;
  notes?: string | null;
}

export function createBatch(ctx: Ctx, input: BatchInput) {
  const m = ctx.db.select().from(s.machines).where(eq(s.machines.id, input.machineId)).get();
  assert(m, "Machine not found");
  assert(!["down", "offline", "maintenance"].includes(m.status), `${m.name} is ${m.status} and cannot run production`);
  const busy = ctx.db.select().from(s.productionBatches).where(and(eq(s.productionBatches.machineId, m.id), eq(s.productionBatches.status, "in_progress"))).get();
  assert(!(input.start && busy), `${m.name} is already running batch ${busy?.id}`);
  const op = ctx.db.select().from(s.operators).where(eq(s.operators.id, input.operatorId)).get();
  assert(op && op.roles.includes("machine"), "Operator must be an authorised machine operator");
  assert(input.inputs.length > 0, "Select at least one input lot");
  const lots = new Map<string, typeof s.inventoryLots.$inferSelect>();
  for (const i of input.inputs) {
    assert(i.qtyKg > 0, "Input quantities must be positive");
    const l = ctx.db.select().from(s.inventoryLots).where(eq(s.inventoryLots.id, i.lotId)).get();
    assert(l, `Lot ${i.lotId} not found`);
    assert(l.status !== "quarantined", `Lot ${l.id} is quarantined`);
    assert(i.qtyKg <= l.availableKg + 0.001, `Insufficient inventory in ${l.id}: requested ${i.qtyKg} kg, available ${l.availableKg} kg`);
    lots.set(l.id, l);
  }
  const id = nextId(ctx.db, PREFIX.batch);
  const inputQty = round(sum(input.inputs, (i) => i.qtyKg));
  ctx.db.insert(s.productionBatches).values({
    id, machineId: m.id, operatorId: op.id, shiftId: input.shiftId ?? null, productId: input.productId, inputQtyKg: inputQty, startAt: input.startAt,
    endAt: null, outputQty: null, status: input.start ? "in_progress" : "planned", notes: input.notes ?? null, isDemo: ctx.actorType === "system",
  }).run();
  for (const i of input.inputs) {
    const l = lots.get(i.lotId)!;
    ctx.db.insert(s.batchInputs).values({ id: nextId(ctx.db, PREFIX.batchInput, 5), batchId: id, lotId: l.id, qtyKg: i.qtyKg, unitCost: l.unitCost }).run();
    const avail = round(l.availableKg - i.qtyKg);
    ctx.db.update(s.inventoryLots).set({ availableKg: avail, reservedKg: round(l.reservedKg + i.qtyKg), status: avail === 0 ? "reserved" : l.status }).where(eq(s.inventoryLots.id, l.id)).run();
    ctx.db.insert(s.stockMovements).values({ id: nextId(ctx.db, PREFIX.movement, 5), lotType: "raw", lotId: l.id, type: "reserve", qty: -i.qtyKg, refType: "batch", refId: id, reason: `Reserved for batch ${id}`, actor: ctx.actor, at: input.startAt }).run();
  }
  if (input.start) ctx.db.update(s.machines).set({ status: "running" }).where(eq(s.machines.id, m.id)).run();
  audit(ctx, "batch.create", "production_batch", id, null, { machineId: m.id, productId: input.productId, inputQty, inputs: input.inputs });
  return { id };
}

export function startBatch(ctx: Ctx, batchId: string, at?: string) {
  const b = ctx.db.select().from(s.productionBatches).where(eq(s.productionBatches.id, batchId)).get();
  assert(b && b.status === "planned", "Only planned batches can be started");
  const m = ctx.db.select().from(s.machines).where(eq(s.machines.id, b.machineId)).get()!;
  assert(!["down", "offline", "maintenance"].includes(m.status), `${m.name} is ${m.status}`);
  const busy = ctx.db.select().from(s.productionBatches).where(and(eq(s.productionBatches.machineId, m.id), eq(s.productionBatches.status, "in_progress"))).get();
  assert(!busy, `${m.name} is already running batch ${busy?.id}`);
  ctx.db.update(s.productionBatches).set({ status: "in_progress", startAt: at ?? ctx.now }).where(eq(s.productionBatches.id, batchId)).run();
  ctx.db.update(s.machines).set({ status: "running" }).where(eq(s.machines.id, m.id)).run();
  audit(ctx, "batch.start", "production_batch", batchId, { status: "planned" }, { status: "in_progress" });
}

export interface BatchCosts {
  transportCost?: number | null;
  labourCost?: number | null;
  electricityKwh?: number | null;
  electricityCost?: number | null;
  consumablesCost?: number | null;
  otherCost?: number | null;
}

/** Cost summary for a batch using the shared calculation library. */
export function computeBatchCost(db: Tx, batchId: string) {
  const b = db.select().from(s.productionBatches).where(eq(s.productionBatches.id, batchId)).get();
  assert(b, "Batch not found");
  const m = db.select().from(s.machines).where(eq(s.machines.id, b.machineId)).get()!;
  const inputs = db.select().from(s.batchInputs).where(eq(s.batchInputs.batchId, batchId)).all();
  const maint = db.select().from(s.maintenanceRecords).where(and(eq(s.maintenanceRecords.machineId, m.id), eq(s.maintenanceRecords.status, "completed"))).all();
  const dur = b.endAt ? hoursBetween(b.startAt, b.endAt) : 0;
  return batchCost(
    {
      inputs, transportCost: b.transportCost, labourCost: b.labourCost, electricityCost: b.electricityCost, consumablesCost: b.consumablesCost, otherCost: b.otherCost,
      durationHours: dur, outputQty: b.outputQty, depreciationPerHour: depreciationPerHour(m),
      maintenancePerHour: maintenanceRatePerHour(sum(maint, (x) => x.cost ?? 0), Math.max(m.operatingHours, 1)),
    },
    b.inputQtyKg,
  );
}

export function completeBatch(ctx: Ctx, batchId: string, input: { endAt: string; outputQty: number; costs?: BatchCosts; notes?: string | null }) {
  const b = ctx.db.select().from(s.productionBatches).where(eq(s.productionBatches.id, batchId)).get();
  assert(b, "Batch not found");
  assert(b.status === "in_progress", `Batch must be in progress to complete (currently ${b.status})`);
  assert(input.endAt > b.startAt, "End time must be after start time");
  assert(input.outputQty > 0, "Output quantity must be greater than zero");
  const product = ctx.db.select().from(s.products).where(eq(s.products.id, b.productId)).get()!;
  const m = ctx.db.select().from(s.machines).where(eq(s.machines.id, b.machineId)).get()!;
  const dur = hoursBetween(b.startAt, input.endAt);

  ctx.db.update(s.productionBatches).set({ status: "completed", endAt: input.endAt, outputQty: input.outputQty, notes: input.notes ?? b.notes, ...(input.costs ?? {}) }).where(eq(s.productionBatches.id, batchId)).run();
  // consume reserved inventory
  const inputs = ctx.db.select().from(s.batchInputs).where(eq(s.batchInputs.batchId, batchId)).all();
  for (const i of inputs) {
    const l = ctx.db.select().from(s.inventoryLots).where(eq(s.inventoryLots.id, i.lotId)).get()!;
    const reserved = round(l.reservedKg - i.qtyKg);
    ctx.db.update(s.inventoryLots).set({ reservedKg: reserved, consumedKg: round(l.consumedKg + i.qtyKg), status: l.availableKg === 0 && reserved <= 0 ? "depleted" : l.availableKg > 0 ? "available" : "reserved" }).where(eq(s.inventoryLots.id, l.id)).run();
    ctx.db.insert(s.stockMovements).values({ id: nextId(ctx.db, PREFIX.movement, 5), lotType: "raw", lotId: l.id, type: "consume", qty: -i.qtyKg, refType: "batch", refId: batchId, reason: `Consumed by ${batchId}`, actor: ctx.actor, at: input.endAt }).run();
  }
  ctx.db.update(s.machines).set({ operatingHours: round(m.operatingHours + dur, 1), status: "idle" }).where(eq(s.machines.id, m.id)).run();

  const cost = computeBatchCost(ctx.db, batchId);
  const plId = nextId(ctx.db, PREFIX.productLot);
  ctx.db.insert(s.productLots).values({ id: plId, productId: b.productId, batchId, manufacturedQty: input.outputQty, availableQty: input.outputQty, unitCost: cost.costPerUnit ?? 0, costComplete: cost.complete, manufacturedAt: input.endAt, isDemo: ctx.actorType === "system" }).run();
  ctx.db.insert(s.stockMovements).values({ id: nextId(ctx.db, PREFIX.movement, 5), lotType: "product", lotId: plId, type: "production", qty: input.outputQty, refType: "batch", refId: batchId, reason: "Finished goods from production", actor: ctx.actor, at: input.endAt }).run();
  if (!cost.complete) {
    ctx.db.insert(s.exceptions).values({
      id: nextId(ctx.db, PREFIX.exception), title: `Incomplete production cost on ${batchId}`, category: "finance", severity: "medium", relatedType: "production_batch", relatedId: batchId,
      description: `Missing cost components: ${cost.missing.join(", ")}. Product cost and profit for lot ${plId} are provisional.`, evidence: { missing: cost.missing.join(", ") },
      createdAt: input.endAt, status: "open", source: "system", ruleKey: `incomplete_cost:${batchId}`,
    }).run();
  }
  audit(ctx, "batch.complete", "production_batch", batchId, { status: "in_progress" }, { status: "completed", outputQty: input.outputQty, productLot: plId, total: cost.total });
  event(ctx, "batch_completed", `Production batch ${batchId} completed`, `${input.outputQty} ${product.unit} of ${product.name} on ${m.name}`, `/production/${batchId}`);
  return { productLotId: plId, cost };
}

/** Updates cost components after the fact and re-prices the product lot and any COGS snapshots. */
export function updateBatchCosts(ctx: Ctx, batchId: string, costs: BatchCosts) {
  const b = ctx.db.select().from(s.productionBatches).where(eq(s.productionBatches.id, batchId)).get();
  assert(b, "Batch not found");
  for (const v of Object.values(costs)) assert(v == null || v >= 0, "Costs cannot be negative");
  ctx.db.update(s.productionBatches).set(costs).where(eq(s.productionBatches.id, batchId)).run();
  const cost = computeBatchCost(ctx.db, batchId);
  const lot = ctx.db.select().from(s.productLots).where(eq(s.productLots.batchId, batchId)).get();
  if (lot && cost.costPerUnit != null) {
    ctx.db.update(s.productLots).set({ unitCost: cost.costPerUnit, costComplete: cost.complete }).where(eq(s.productLots.id, lot.id)).run();
    ctx.db.update(s.salesOrderItems).set({ unitCost: cost.costPerUnit }).where(eq(s.salesOrderItems.productLotId, lot.id)).run();
  }
  if (cost.complete) ctx.db.update(s.exceptions).set({ status: "resolved", resolutionNotes: "Cost components completed." }).where(and(eq(s.exceptions.ruleKey, `incomplete_cost:${batchId}`), inArray(s.exceptions.status, ["open", "acknowledged", "in_progress", "waiting"]))).run();
  audit(ctx, "batch.costs", "production_batch", batchId, { labourCost: b.labourCost, electricityCost: b.electricityCost, transportCost: b.transportCost }, { ...costs }, cost.complete ? "Cost complete" : `Still missing: ${cost.missing.join(", ")}`);
  return cost;
}

export function cancelBatch(ctx: Ctx, batchId: string, reason: string) {
  const b = ctx.db.select().from(s.productionBatches).where(eq(s.productionBatches.id, batchId)).get();
  assert(b && ["planned", "in_progress"].includes(b.status), "Only planned or in-progress batches can be cancelled");
  assert(reason?.trim(), "Reason required");
  for (const i of ctx.db.select().from(s.batchInputs).where(eq(s.batchInputs.batchId, batchId)).all()) {
    const l = ctx.db.select().from(s.inventoryLots).where(eq(s.inventoryLots.id, i.lotId)).get()!;
    ctx.db.update(s.inventoryLots).set({ availableKg: round(l.availableKg + i.qtyKg), reservedKg: round(l.reservedKg - i.qtyKg), status: "available" }).where(eq(s.inventoryLots.id, l.id)).run();
    ctx.db.insert(s.stockMovements).values({ id: nextId(ctx.db, PREFIX.movement, 5), lotType: "raw", lotId: l.id, type: "release", qty: i.qtyKg, refType: "batch", refId: batchId, reason, actor: ctx.actor, at: ctx.now }).run();
  }
  ctx.db.update(s.productionBatches).set({ status: "cancelled", notes: reason }).where(eq(s.productionBatches.id, batchId)).run();
  if (b.status === "in_progress") ctx.db.update(s.machines).set({ status: "idle" }).where(eq(s.machines.id, b.machineId)).run();
  audit(ctx, "batch.cancel", "production_batch", batchId, { status: b.status }, { status: "cancelled" }, reason);
}

// ───────────────────────── Maintenance ─────────────────────────────
export interface MaintenanceInput {
  machineId: string;
  task: string;
  type: string;
  scheduledDate?: string | null;
  dueHours?: number | null;
  responsible?: string | null;
  notes?: string | null;
  status?: string;
  source?: string;
}
export function scheduleMaintenance(ctx: Ctx, input: MaintenanceInput) {
  assert(input.scheduledDate || input.dueHours, "Provide a scheduled date or an operating-hour limit");
  const id = nextId(ctx.db, PREFIX.maintenance);
  ctx.db.insert(s.maintenanceRecords).values({ id, ...input, scheduledDate: input.scheduledDate ?? null, dueHours: input.dueHours ?? null, responsible: input.responsible ?? null, notes: input.notes ?? null, status: input.status ?? "scheduled", source: input.source ?? "manual", cost: null, completedAt: null }).run();
  audit(ctx, "maintenance.schedule", "maintenance", id, null, { ...input });
  return { id };
}

export function completeMaintenance(ctx: Ctx, id: string, input: { completedAt: string; cost: number; notes?: string | null; responsible?: string | null; partsUsed?: { partId: string; qty: number }[] }) {
  const r = ctx.db.select().from(s.maintenanceRecords).where(eq(s.maintenanceRecords.id, id)).get();
  assert(r, "Maintenance record not found");
  assert(r.status !== "completed", "Already completed");
  assert(input.cost >= 0, "Cost cannot be negative");
  let partsCost = 0;
  for (const p of input.partsUsed ?? []) {
    const part = ctx.db.select().from(s.spareParts).where(eq(s.spareParts.id, p.partId)).get();
    assert(part, "Spare part not found");
    assert(p.qty > 0 && p.qty <= part.qty, `Insufficient stock of ${part.name} (have ${part.qty})`);
    ctx.db.update(s.spareParts).set({ qty: part.qty - p.qty, lastReplacedAt: input.completedAt.slice(0, 10) }).where(eq(s.spareParts.id, part.id)).run();
    partsCost += part.unitCost * p.qty;
    if (part.qty - p.qty < part.reorderLevel) notify(ctx, "low_spares", `Spare part below reorder level: ${part.name}`, { link: "/maintenance?tab=parts", severity: "warning" });
  }
  const total = round(input.cost + partsCost);
  const m = ctx.db.select().from(s.machines).where(eq(s.machines.id, r.machineId)).get()!;
  ctx.db.update(s.maintenanceRecords).set({ status: "completed", completedAt: input.completedAt, cost: total, notes: input.notes ?? r.notes, responsible: input.responsible ?? r.responsible }).where(eq(s.maintenanceRecords.id, id)).run();
  if (r.type !== "inspection") ctx.db.update(s.machines).set({ lastServiceHours: m.operatingHours, lastServiceDate: input.completedAt.slice(0, 10), status: m.status === "maintenance" ? "idle" : m.status }).where(eq(s.machines.id, m.id)).run();
  ctx.db.insert(s.expenses).values({ id: nextId(ctx.db, PREFIX.expense, 5), category: "maintenance", relatedType: "machine", relatedId: m.id, amount: total, date: input.completedAt.slice(0, 10), description: `${r.task} (${id})`, isEstimate: false }).run();
  ctx.db.update(s.exceptions).set({ status: "resolved", resolutionNotes: `Maintenance ${id} completed.` }).where(and(eq(s.exceptions.relatedId, m.id), eq(s.exceptions.ruleKey, `maintenance_overdue:${m.id}`), inArray(s.exceptions.status, ["open", "acknowledged", "in_progress", "waiting", "draft"]))).run();
  audit(ctx, "maintenance.complete", "maintenance", id, { status: r.status }, { status: "completed", cost: total });
  return { cost: total };
}

export interface MaintenanceFinding {
  machineId: string;
  machineName: string;
  rule: string;
  ruleKey: string;
  detail: string;
  severity: "medium" | "high";
  recommendation: string;
  evidence: Record<string, string | number | null>;
}

/** Transparent rule-based checks (NOT predictive AI). */
export function evaluateMaintenanceRules(db: Tx, today: string, cfg = { hoursWarning: 10, daysWarning: 7 }): MaintenanceFinding[] {
  const out: MaintenanceFinding[] = [];
  const ms = db.select().from(s.machines).all();
  const sensorsAll = db.select().from(s.sensors).all();
  for (const m of ms) {
    const since = m.operatingHours - m.lastServiceHours;
    const remaining = m.serviceIntervalHours - since;
    if (remaining < 0)
      out.push({ machineId: m.id, machineName: m.name, rule: `Operating hours since last service (${round(since, 1)} h) exceed the configured interval (${m.serviceIntervalHours} h)`, ruleKey: `maintenance_overdue:${m.id}`, detail: `Overdue by ${round(-remaining, 1)} h`, severity: "high", recommendation: "Schedule a full service immediately and inspect wear parts.", evidence: { operatingHours: m.operatingHours, lastServiceHours: m.lastServiceHours, interval: m.serviceIntervalHours } });
    else if (remaining <= cfg.hoursWarning)
      out.push({ machineId: m.id, machineName: m.name, rule: `Service due within ${cfg.hoursWarning} operating hours`, ruleKey: `maintenance_due:${m.id}`, detail: `${round(remaining, 1)} h remaining`, severity: "medium", recommendation: "Plan a service in the next shift window.", evidence: { remainingHours: round(remaining, 1), interval: m.serviceIntervalHours } });
    const sched = db.select().from(s.maintenanceRecords).where(and(eq(s.maintenanceRecords.machineId, m.id), inArray(s.maintenanceRecords.status, ["scheduled", "draft"]))).all();
    for (const r of sched) {
      if (r.scheduledDate) {
        const days = (new Date(r.scheduledDate).getTime() - new Date(today).getTime()) / 86_400_000;
        if (days < 0) out.push({ machineId: m.id, machineName: m.name, rule: `Scheduled service date passed (${r.scheduledDate})`, ruleKey: `maintenance_date_overdue:${r.id}`, detail: `${r.task} is ${Math.round(-days)} day(s) overdue`, severity: "high", recommendation: "Complete or reschedule the overdue maintenance task.", evidence: { task: r.id, scheduled: r.scheduledDate } });
        else if (days <= cfg.daysWarning) out.push({ machineId: m.id, machineName: m.name, rule: `Scheduled service within ${cfg.daysWarning} days`, ruleKey: `maintenance_date_due:${r.id}`, detail: `${r.task} on ${r.scheduledDate}`, severity: "medium", recommendation: "Confirm technician and spare parts availability.", evidence: { task: r.id, scheduled: r.scheduledDate } });
      }
    }
    for (const sn of sensorsAll.filter((x) => x.machineId === m.id)) {
      const last = db.select().from(s.sensorReadings).where(eq(s.sensorReadings.sensorId, sn.id)).all().sort((a, b) => (a.recordedAt < b.recordedAt ? 1 : -1))[0];
      if (!last) continue;
      if ((sn.warnMax != null && last.value > sn.warnMax) || (sn.warnMin != null && last.value < sn.warnMin))
        out.push({ machineId: m.id, machineName: m.name, rule: `${sn.label} warning limit (${sn.warnMin ?? "−"}–${sn.warnMax ?? "−"} ${sn.unit})`, ruleKey: `sensor:${sn.id}`, detail: `Latest SIMULATED reading ${last.value} ${sn.unit} at ${last.recordedAt.slice(0, 16).replace("T", " ")}`, severity: "high", recommendation: `Inspect ${sn.label.toLowerCase()} source before the next batch.`, evidence: { value: last.value, unit: sn.unit, readingId: last.id } });
    }
  }
  return out;
}

export function adjustSparePart(ctx: Ctx, partId: string, delta: number, reason: string) {
  const p = ctx.db.select().from(s.spareParts).where(eq(s.spareParts.id, partId)).get();
  assert(p, "Part not found");
  assert(reason?.trim(), "Reason required");
  assert(p.qty + delta >= 0, "Stock cannot go negative");
  ctx.db.update(s.spareParts).set({ qty: p.qty + delta }).where(eq(s.spareParts.id, partId)).run();
  audit(ctx, "spare_part.adjust", "spare_part", partId, { qty: p.qty }, { qty: p.qty + delta }, reason);
}
