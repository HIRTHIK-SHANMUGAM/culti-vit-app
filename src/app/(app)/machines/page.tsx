import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { lookups, machineSummary } from "@/server/queries/lookups";
import { allBatchCosts } from "@/server/queries/metrics";
import { can } from "@/lib/rbac";
import { MachinesView } from "./view";

export const metadata = { title: "Production & Machines · FibreFlow" };

export default async function MachinesPage() {
  const user = await requirePage("production:view");
  const db = getDb();
  const maint = db.select().from(s.maintenanceRecords).all();
  const sensors = db.select().from(s.sensors).all();
  const lastReading = (sid: string) => db.select().from(s.sensorReadings).where(eq(s.sensorReadings.sensorId, sid)).orderBy(desc(s.sensorReadings.recordedAt)).limit(1).get();
  const machines = db.select().from(s.machines).all().map((m) => ({
    ...m, ...machineSummary(m, maint),
    alerts: sensors.filter((x) => x.machineId === m.id).filter((x) => { const r = lastReading(x.id); return r && ((x.warnMax != null && r.value > x.warnMax) || (x.warnMin != null && r.value < x.warnMin)); }).length,
  }));
  const products = new Map(db.select().from(s.products).all().map((p) => [p.id, p]));
  const ops = new Map(db.select().from(s.operators).all().map((o) => [o.id, o.name]));
  const mn = new Map(machines.map((m) => [m.id, m.name]));
  const costs = new Map(allBatchCosts().map((c) => [c.batch.id, c.cost]));
  const batches = db.select().from(s.productionBatches).orderBy(desc(s.productionBatches.startAt)).all().map((b) => ({
    ...b, machine: mn.get(b.machineId) ?? "", product: products.get(b.productId)?.name ?? "", unit: products.get(b.productId)?.unit ?? "", operator: ops.get(b.operatorId) ?? "",
    yieldPct: costs.get(b.id)?.yieldPct ?? null, total: costs.get(b.id)?.total ?? null, costPerUnit: costs.get(b.id)?.costPerUnit ?? null, complete: costs.get(b.id)?.complete ?? null,
  }));
  const lk = lookups();
  const lots = db.select().from(s.inventoryLots).all().filter((l) => l.availableKg > 0);
  const mats = new Map(lk.materials.map((m) => [m.value, m.label]));
  return (
    <MachinesView machines={machines} batches={batches} operators={lk.operators.filter((o) => o.roles.includes("machine") && o.status === "active")} products={lk.products.filter((p) => p.status === "active")}
      lots={lots.map((l) => ({ value: l.id, label: `${l.id} · ${mats.get(l.materialTypeId)} · ${Math.round(l.availableKg).toLocaleString("en-IN")} kg`, available: l.availableKg, material: l.materialTypeId }))}
      canWrite={can(user.role, "production:write")} />
  );
}
