import { notFound } from "next/navigation";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { findDuplicates } from "@/server/services/farmers";
import { farmerBalance } from "@/server/services/commerce";
import { lookups } from "@/server/queries/lookups";
import { can } from "@/lib/rbac";
import { FarmerProfile } from "./view";

export default async function FarmerPage({ params }: PageProps<"/farmers/[id]">) {
  const user = await requirePage("farmers:view");
  const { id } = await params;
  const db = getDb();
  const farmer = db.select().from(s.farmers).where(eq(s.farmers.id, id)).get();
  if (!farmer) notFound();
  const allocations = db.select().from(s.orderAllocations).where(eq(s.orderAllocations.farmerId, id)).all();
  const orderIds = [...new Set(allocations.map((a) => a.orderId))];
  const orders = orderIds.length ? db.select().from(s.procurementOrders).where(inArray(s.procurementOrders.id, orderIds)).all() : [];
  const mats = Object.fromEntries(db.select().from(s.materialTypes).all().map((m) => [m.id, m.name]));
  const data = {
    farmer,
    farms: db.select().from(s.farms).where(eq(s.farms.farmerId, id)).all(),
    parcels: db.select().from(s.landParcels).where(eq(s.landParcels.farmerId, id)).all(),
    crops: db.select().from(s.cropRecords).where(eq(s.cropRecords.farmerId, id)).all().map((c) => ({ ...c, material: c.materialTypeId ? mats[c.materialTypeId] : null })),
    calls: db.select().from(s.callRecords).where(eq(s.callRecords.farmerId, id)).orderBy(desc(s.callRecords.startedAt)).all(),
    allocations: allocations.map((a) => { const o = orders.find((x) => x.id === a.orderId)!; return { ...a, orderStatus: o.status, material: mats[o.materialTypeId], requiredDate: o.requiredDate }; }),
    collections: db.select().from(s.collectionRecords).where(eq(s.collectionRecords.farmerId, id)).orderBy(desc(s.collectionRecords.completedAt)).all().map((c) => ({ ...c, material: mats[c.materialTypeId] })),
    ledger: db.select().from(s.farmerLedger).where(eq(s.farmerLedger.farmerId, id)).orderBy(desc(s.farmerLedger.date)).all(),
    payments: db.select().from(s.payments).where(and(eq(s.payments.partyType, "farmer"), eq(s.payments.partyId, id))).orderBy(desc(s.payments.date)).all(),
    contracts: db.select().from(s.supplierContracts).where(eq(s.supplierContracts.farmerId, id)).all().map((c) => ({ ...c, material: mats[c.materialTypeId] })),
    audit: db.select().from(s.auditLogs).where(and(eq(s.auditLogs.entityType, "farmer"), eq(s.auditLogs.entityId, id))).orderBy(desc(s.auditLogs.at)).limit(40).all(),
    exceptions: db.select().from(s.exceptions).where(and(eq(s.exceptions.relatedType, "farmer"), eq(s.exceptions.relatedId, id))).all(),
    balance: farmerBalance({ db }, id),
    duplicates: findDuplicates({ db }, { phone: farmer.phone, email: farmer.email }, id),
  };
  const lk = lookups();
  return (
    <FarmerProfile data={data} materials={lk.materials}
      perms={{ write: can(user.role, "farmers:write"), land: can(user.role, "land:write"), verify: can(user.role, "land:verify"), finance: can(user.role, "finance:write"), contracts: can(user.role, "contracts:write") }} />
  );
}
