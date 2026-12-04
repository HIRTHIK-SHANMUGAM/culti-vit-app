import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { can } from "@/lib/rbac";
import { PLANT } from "@/lib/geo";
import { LandView } from "./view";

export const metadata = { title: "Land Intelligence · FibreFlow" };

export default async function LandPage() {
  const user = await requirePage("land:view");
  const db = getDb();
  const farmers = db.select().from(s.farmers).all();
  const fname = new Map(farmers.map((f) => [f.id, f.fullName]));
  const parcels = db.select().from(s.landParcels).all().map((p) => ({ ...p, farmerName: fname.get(p.farmerId) ?? p.farmerId }));
  const linked = new Set(parcels.map((p) => p.registryRecordId));
  const registry = db.select().from(s.registryRecords).all().map((r) => ({ ...r, linked: linked.has(r.id) }));
  const crops = db.select().from(s.cropRecords).all();
  const farms = db.select().from(s.farms).all();
  return (
    <LandView parcels={parcels} registry={registry} plant={PLANT}
      crops={crops.map((c) => ({ parcelId: c.parcelId, cropType: c.cropType, est: c.estimatedBiomassKg, harvestStart: c.harvestStart }))}
      farmers={farmers.map((f) => ({ value: f.id, label: `${f.fullName} · ${f.village} (${f.id})`, district: f.district, taluk: f.taluk, village: f.village, name: f.fullName }))}
      farms={farms.map((x) => ({ value: x.id, label: x.name, farmerId: x.farmerId }))}
      perms={{ write: can(user.role, "land:write"), verify: can(user.role, "land:verify") }} />
  );
}
