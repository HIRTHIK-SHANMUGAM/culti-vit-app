import { desc } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { lookups } from "@/server/queries/lookups";
import { can } from "@/lib/rbac";
import { ShiftsView } from "./view";

export const metadata = { title: "Machine Operator Shifts · FibreFlow" };

export default async function ShiftsPage() {
  const user = await requirePage("production:view");
  const db = getDb();
  const ops = new Map(db.select().from(s.operators).all().map((o) => [o.id, o.name]));
  const ms = new Map(db.select().from(s.machines).all().map((m) => [m.id, m.name]));
  const batches = db.select().from(s.productionBatches).all();
  const shifts = db.select().from(s.machineShifts).orderBy(desc(s.machineShifts.date)).all().map((x) => ({
    ...x, operator: ops.get(x.operatorId) ?? x.operatorId, machine: ms.get(x.machineId) ?? x.machineId, batchCount: batches.filter((b) => b.shiftId === x.id).length, output: batches.filter((b) => b.shiftId === x.id).reduce((a, b) => a + (b.outputQty ?? 0), 0),
  }));
  const l = lookups();
  return <ShiftsView shifts={shifts} operators={l.operators.filter((o) => o.roles.includes("machine"))} machines={l.machines} canWrite={can(user.role, "production:write")} />;
}
