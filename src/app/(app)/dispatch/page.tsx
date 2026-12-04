import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { can } from "@/lib/rbac";
import { haversineKm, PLANT, VILLAGES } from "@/lib/geo";
import { DispatchView } from "./view";

export const metadata = { title: "Dispatch & Scheduling · FibreFlow" };

export default async function DispatchPage({ searchParams }: PageProps<"/dispatch">) {
  const user = await requirePage("dispatch:view");
  const sp = await searchParams;
  const db = getDb();
  const farmers = new Map(db.select().from(s.farmers).all().map((f) => [f.id, f]));
  const farms = db.select().from(s.farms).all();
  const orders = new Map(db.select().from(s.procurementOrders).all().map((o) => [o.id, o]));
  const mats = new Map(db.select().from(s.materialTypes).all().map((m) => [m.id, m.name]));
  const operators = db.select().from(s.operators).all();
  const vehicles = db.select().from(s.vehicles).all();
  const loc = (farmerId: string, farmId: string | null) => {
    const fm = farms.find((x) => x.id === farmId) ?? farms.find((x) => x.farmerId === farmerId);
    const f = farmers.get(farmerId);
    const v = VILLAGES.find((x) => x.name === f?.village);
    return fm ? { lat: fm.lat, lng: fm.lng } : f?.lat && f?.lng ? { lat: f.lat, lng: f.lng } : v ? { lat: v.lat, lng: v.lng } : { lat: PLANT.lat, lng: PLANT.lng };
  };
  const assignments = db.select().from(s.collectionAssignments).all().map((a) => {
    const p = loc(a.farmerId, a.farmId);
    const o = orders.get(a.orderId)!;
    return {
      ...a, farmerName: farmers.get(a.farmerId)?.fullName ?? a.farmerId, village: farmers.get(a.farmerId)?.village ?? "", material: mats.get(o.materialTypeId) ?? "",
      operator: operators.find((x) => x.id === a.operatorId)?.name ?? "—", vehicle: vehicles.find((x) => x.id === a.vehicleId)?.regNumber ?? "—", ...p, km: Math.round(haversineKm(p, PLANT) * 10) / 10,
    };
  });
  const pending = db.select().from(s.orderAllocations).all().filter((a) => a.status === "accepted" || (a.status === "sent")).map((a) => {
    const o = orders.get(a.orderId)!;
    const p = loc(a.farmerId, a.farmId);
    return { ...a, farmerName: farmers.get(a.farmerId)?.fullName ?? a.farmerId, village: farmers.get(a.farmerId)?.village ?? "", material: mats.get(o.materialTypeId) ?? "", requiredDate: o.requiredDate, orderStatus: o.status, priority: o.priority, ...p, km: Math.round(haversineKm(p, PLANT) * 10) / 10 };
  }).filter((a) => !["awaiting_approval", "draft", "proposed", "cancelled", "completed"].includes(a.orderStatus));
  return (
    <DispatchView assignments={assignments} pending={pending} plant={PLANT} autoAssign={typeof sp.assign === "string" ? sp.assign : undefined}
      operators={operators.map((o) => ({ id: o.id, name: o.name, field: o.roles.includes("field"), status: o.status, location: o.location }))}
      vehicles={vehicles.map((v) => ({ id: v.id, regNumber: v.regNumber, type: v.type, capacityKg: v.capacityKg, status: v.status }))}
      canWrite={can(user.role, "dispatch:write")} />
  );
}
