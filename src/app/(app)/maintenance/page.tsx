import { desc } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { lookups } from "@/server/queries/lookups";
import { evaluateMaintenanceRules } from "@/server/services/production";
import { can } from "@/lib/rbac";
import { todayISO } from "@/lib/utils";
import { MaintenanceView } from "./view";

export const metadata = { title: "Maintenance & Spares · FibreFlow" };

export default async function MaintenancePage() {
  const user = await requirePage("maintenance:view");
  const db = getDb();
  const ms = new Map(db.select().from(s.machines).all().map((m) => [m.id, m.name]));
  const tasks = db.select().from(s.maintenanceRecords).orderBy(desc(s.maintenanceRecords.scheduledDate)).all().map((t) => ({ ...t, machine: ms.get(t.machineId) ?? t.machineId }));
  const findings = evaluateMaintenanceRules(db, todayISO());
  const parts = db.select().from(s.spareParts).all();
  return <MaintenanceView tasks={tasks} findings={findings} parts={parts} machines={lookups().machines} canWrite={can(user.role, "maintenance:write")} />;
}
