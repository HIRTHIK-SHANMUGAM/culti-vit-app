import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { machineSummary } from "@/server/queries/lookups";
import { allBatchCosts } from "@/server/queries/metrics";
import { evaluateMaintenanceRules } from "@/server/services/production";
import { can } from "@/lib/rbac";
import { todayISO } from "@/lib/utils";
import { MachineDetail } from "./view";

export default async function MachinePage({ params }: PageProps<"/machines/[id]">) {
  const user = await requirePage("production:view");
  const { id } = await params;
  const db = getDb();
  const m = db.select().from(s.machines).where(eq(s.machines.id, id)).get();
  if (!m) notFound();
  const maint = db.select().from(s.maintenanceRecords).where(eq(s.maintenanceRecords.machineId, id)).orderBy(desc(s.maintenanceRecords.scheduledDate)).all();
  const sensors = db.select().from(s.sensors).where(eq(s.sensors.machineId, id)).all().map((sn) => ({
    ...sn, readings: db.select().from(s.sensorReadings).where(eq(s.sensorReadings.sensorId, sn.id)).orderBy(asc(s.sensorReadings.recordedAt)).all().slice(-48).map((r) => ({ t: r.recordedAt, v: r.value })),
  }));
  const ops = new Map(db.select().from(s.operators).all().map((o) => [o.id, o.name]));
  const products = new Map(db.select().from(s.products).all().map((p) => [p.id, p]));
  const costs = new Map(allBatchCosts().map((c) => [c.batch.id, c.cost]));
  const batches = db.select().from(s.productionBatches).where(eq(s.productionBatches.machineId, id)).orderBy(desc(s.productionBatches.startAt)).all().map((b) => ({ ...b, product: products.get(b.productId)?.name ?? "", unit: products.get(b.productId)?.unit ?? "", total: costs.get(b.id)?.total ?? null, costPerUnit: costs.get(b.id)?.costPerUnit ?? null, complete: costs.get(b.id)?.complete ?? null }));
  const shifts = db.select().from(s.machineShifts).where(eq(s.machineShifts.machineId, id)).orderBy(desc(s.machineShifts.date)).all().map((x) => ({ ...x, operator: ops.get(x.operatorId) ?? x.operatorId }));
  const downtime = db.select().from(s.machineDowntime).where(eq(s.machineDowntime.machineId, id)).orderBy(desc(s.machineDowntime.startAt)).all();
  const findings = evaluateMaintenanceRules(db, todayISO()).filter((f) => f.machineId === id);
  const parts = db.select().from(s.spareParts).all().filter((p) => p.machineCompat === "all" || p.machineCompat.includes(m.type) || p.machineCompat.includes(m.id));
  return <MachineDetail machine={m} summary={machineSummary(m, maint)} maintenance={maint} sensors={sensors} batches={batches} shifts={shifts} downtime={downtime} findings={findings} parts={parts} canWrite={can(user.role, "production:write")} canMaint={can(user.role, "maintenance:write")} />;
}
