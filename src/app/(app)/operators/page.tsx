import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { can } from "@/lib/rbac";
import { todayISO } from "@/lib/utils";
import { OperatorsView } from "./view";

export const metadata = { title: "Operators · FibreFlow" };

export default async function OperatorsPage() {
  const user = await requirePage("operators:view");
  const db = getDb();
  const today = todayISO();
  const asn = db.select().from(s.collectionAssignments).all();
  const shifts = db.select().from(s.machineShifts).all();
  const cols = db.select().from(s.collectionRecords).all();
  const batches = db.select().from(s.productionBatches).all();
  const machines = new Map(db.select().from(s.machines).all().map((m) => [m.id, m.name]));
  const fn = new Map(db.select({ id: s.farmers.id, n: s.farmers.fullName }).from(s.farmers).all().map((f) => [f.id, f.n]));
  const vehicles = db.select().from(s.vehicles).all();
  const operators = db.select().from(s.operators).all().map((o) => {
    const a = asn.filter((x) => x.operatorId === o.id);
    const sh = shifts.filter((x) => x.operatorId === o.id);
    return {
      ...o, assignedToday: a.filter((x) => x.scheduledDate === today && x.status !== "cancelled").length, upcoming: a.filter((x) => x.scheduledDate >= today && ["scheduled", "in_progress", "delayed"].includes(x.status)).length,
      collections: a.filter((x) => x.status === "completed").length, collectedKg: cols.filter((c) => a.some((x) => x.id === c.assignmentId)).reduce((t, c) => t + c.acceptedKg, 0),
      shiftsToday: sh.filter((x) => x.date === today).length, shifts: sh.length, batches: batches.filter((b) => b.operatorId === o.id).length,
      vehicle: vehicles.find((v) => v.homeOperatorId === o.id)?.regNumber ?? null,
      recent: [
        ...a.slice(-6).map((x) => ({ id: x.id, when: `${x.scheduledDate} ${x.scheduledTime}`, what: `Collection from ${fn.get(x.farmerId) ?? x.farmerId} · ${Math.round(x.expectedQtyKg)} kg`, status: x.status })),
        ...sh.slice(-6).map((x) => ({ id: x.id, when: `${x.date} ${x.startTime}`, what: `Shift on ${machines.get(x.machineId) ?? x.machineId} (${x.startTime}–${x.endTime})`, status: x.status })),
      ].sort((p, q) => (p.when < q.when ? 1 : -1)).slice(0, 8),
    };
  });
  return <OperatorsView operators={operators} vehicles={vehicles.map((v) => ({ ...v, operator: operators.find((o) => o.id === v.homeOperatorId)?.name ?? null, trips: asn.filter((a) => a.vehicleId === v.id && a.status === "completed").length }))} canWrite={can(user.role, "operators:write")} />;
}
