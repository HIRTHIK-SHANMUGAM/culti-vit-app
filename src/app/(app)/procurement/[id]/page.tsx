import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { lookups } from "@/server/queries/lookups";
import { can } from "@/lib/rbac";
import { haversineKm, PLANT } from "@/lib/geo";
import { OrderDetail } from "./view";

export default async function OrderPage({ params }: PageProps<"/procurement/[id]">) {
  const user = await requirePage("procurement:view");
  const { id } = await params;
  const db = getDb();
  const order = db.select().from(s.procurementOrders).where(eq(s.procurementOrders.id, id)).get();
  if (!order) notFound();
  const material = db.select().from(s.materialTypes).where(eq(s.materialTypes.id, order.materialTypeId)).get()!;
  const farmers = db.select().from(s.farmers).all();
  const fm = new Map(farmers.map((f) => [f.id, f]));
  const farms = db.select().from(s.farms).all();
  const contracts = db.select().from(s.supplierContracts).where(eq(s.supplierContracts.materialTypeId, order.materialTypeId)).all().filter((c) => c.status === "active");
  const crops = db.select().from(s.cropRecords).where(eq(s.cropRecords.materialTypeId, order.materialTypeId)).all();
  const allocations = db.select().from(s.orderAllocations).where(eq(s.orderAllocations.orderId, id)).all().map((a) => ({ ...a, farmerName: fm.get(a.farmerId)?.fullName ?? a.farmerId, village: fm.get(a.farmerId)?.village ?? "" }));
  const ops = new Map(db.select().from(s.operators).all().map((o) => [o.id, o.name]));
  const vehicles = new Map(db.select().from(s.vehicles).all().map((v) => [v.id, v.regNumber]));
  const assignments = db.select().from(s.collectionAssignments).where(eq(s.collectionAssignments.orderId, id)).all().map((a) => ({ ...a, farmerName: fm.get(a.farmerId)?.fullName ?? a.farmerId, operator: a.operatorId ? ops.get(a.operatorId) ?? "" : "—", vehicle: a.vehicleId ? vehicles.get(a.vehicleId) ?? "" : "—" }));
  const collections = db.select().from(s.collectionRecords).where(eq(s.collectionRecords.orderId, id)).all().map((c) => ({ ...c, farmerName: fm.get(c.farmerId)?.fullName ?? c.farmerId }));
  const events = db.select().from(s.orderEvents).where(eq(s.orderEvents.orderId, id)).orderBy(asc(s.orderEvents.at)).all();
  const approvals = db.select().from(s.approvals).where(eq(s.approvals.relatedId, id)).all();
  // candidate farmers: those with matching crops or contracts, ranked by distance
  const candIds = new Set([...crops.map((c) => c.farmerId), ...contracts.map((c) => c.farmerId)]);
  const candidates = [...candIds].map((fid) => {
    const f = fm.get(fid)!;
    const farm = farms.find((x) => x.farmerId === fid);
    const c = contracts.find((x) => x.farmerId === fid);
    const est = crops.filter((x) => x.farmerId === fid).reduce((a, x) => a + x.estimatedBiomassKg, 0);
    return { value: fid, farmId: farm?.id ?? null, label: `${f.fullName} · ${f.village}${c ? ` · contract ₹${c.baseRate}` : ""} · est. ${(est / 1000).toFixed(1)} t · ${farm ? haversineKm(farm, PLANT).toFixed(0) : "?"} km`, rate: c?.baseRate ?? null, status: f.accountStatus };
  }).filter((c) => c.status === "active");
  const otherFarmers = lookups().farmers.filter((f) => !candIds.has(f.value) && f.status === "active");
  return (
    <OrderDetail order={order} material={material.name} allocations={allocations} assignments={assignments} collections={collections} events={events} approvals={approvals}
      candidates={[...candidates, ...otherFarmers.map((f) => ({ value: f.value, farmId: null, label: `${f.label} (no matching crop)`, rate: null, status: "active" }))]}
      perms={{ write: can(user.role, "procurement:write"), dispatch: can(user.role, "dispatch:write") }} />
  );
}
