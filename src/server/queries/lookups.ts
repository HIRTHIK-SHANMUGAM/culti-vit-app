import "server-only";
import { asc } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";

/** Option lists for forms (id + label). */
export function lookups() {
  const db = getDb();
  return {
    materials: db.select().from(s.materialTypes).orderBy(asc(s.materialTypes.name)).all().map((m) => ({ value: m.id, label: m.name })),
    farmers: db.select({ id: s.farmers.id, n: s.farmers.fullName, v: s.farmers.village, st: s.farmers.accountStatus }).from(s.farmers).orderBy(asc(s.farmers.fullName)).all().map((f) => ({ value: f.id, label: `${f.n} · ${f.v} (${f.id})`, status: f.st })),
    operators: db.select().from(s.operators).orderBy(asc(s.operators.name)).all().map((o) => ({ value: o.id, label: `${o.name} (${o.roles.join(" + ")})`, roles: o.roles, status: o.status })),
    vehicles: db.select().from(s.vehicles).all().map((v) => ({ value: v.id, label: `${v.regNumber} · ${v.type} · ${v.capacityKg.toLocaleString("en-IN")} kg`, status: v.status, capacity: v.capacityKg })),
    machines: db.select().from(s.machines).all().map((m) => ({ value: m.id, label: `${m.name} (${m.id})`, status: m.status })),
    products: db.select().from(s.products).all().map((p) => ({ value: p.id, label: `${p.name} (${p.unit})`, status: p.status, unit: p.unit, price: p.targetPrice })),
    buyers: db.select().from(s.buyers).all().map((b) => ({ value: b.id, label: `${b.organization}`, status: b.status })),
    users: db.select({ name: s.users.name, role: s.users.role }).from(s.users).all().map((u) => ({ value: u.name, label: `${u.name} (${u.role.replace(/_/g, " ")})` })),
  };
}
export type Lookups = ReturnType<typeof lookups>;

/** Shared per-machine summary used by list + detail pages. */
import { depreciationPerHour, maintenanceRatePerHour, sum } from "@/lib/calc";
export function machineSummary(m: typeof s.machines.$inferSelect, maint: (typeof s.maintenanceRecords.$inferSelect)[]) {
  const done = maint.filter((x) => x.machineId === m.id && x.status === "completed");
  const since = m.operatingHours - m.lastServiceHours;
  return {
    sinceService: Math.round(since * 10) / 10, remaining: Math.round((m.serviceIntervalHours - since) * 10) / 10, depPerHour: Math.round(depreciationPerHour(m) * 100) / 100,
    maintPerHour: Math.round(maintenanceRatePerHour(sum(done, (x) => x.cost ?? 0), Math.max(m.operatingHours, 1)) * 100) / 100, maintTotal: sum(done, (x) => x.cost ?? 0),
  };
}
