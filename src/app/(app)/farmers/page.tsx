import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { farmerPayables } from "@/server/queries/metrics";
import { normalizePhone } from "@/server/services/farmers";
import { can } from "@/lib/rbac";
import { sum } from "@/lib/calc";
import { FarmersView } from "./view";

export const metadata = { title: "Farmers · FibreFlow" };

export default async function FarmersPage() {
  const user = await requirePage("farmers:view");
  const db = getDb();
  const farmers = db.select().from(s.farmers).all();
  const parcels = db.select().from(s.landParcels).all();
  const crops = db.select().from(s.cropRecords).all();
  const cols = db.select().from(s.collectionRecords).all();
  const pay = new Map(farmerPayables().map((p) => [p.id, p]));
  const phoneCount = new Map<string, number>();
  for (const f of farmers) phoneCount.set(normalizePhone(f.phone), (phoneCount.get(normalizePhone(f.phone)) ?? 0) + 1);
  const rows = farmers.map((f) => {
    const ps = parcels.filter((p) => p.farmerId === f.id);
    return {
      id: f.id, fullName: f.fullName, phone: f.phone, village: f.village, district: f.district, taluk: f.taluk,
      accountStatus: f.accountStatus, verificationStatus: f.verificationStatus, registrationSource: f.registrationSource, registeredAt: f.registeredAt,
      landAcres: sum(ps, (p) => p.registryAreaAcres ?? p.declaredAreaAcres ?? 0), parcels: ps.length,
      crops: [...new Set(crops.filter((c) => c.farmerId === f.id).map((c) => c.cropType))].join(", "),
      suppliedKg: sum(cols.filter((c) => c.farmerId === f.id), (c) => c.acceptedKg),
      pending: pay.get(f.id)?.pending ?? 0, overdue: !!pay.get(f.id)?.oldestUnpaid,
      possibleDuplicate: (phoneCount.get(normalizePhone(f.phone)) ?? 0) > 1,
    };
  });
  return <FarmersView rows={rows} canWrite={can(user.role, "farmers:write")} />;
}
