import { desc } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { QualityView } from "./view";

export const metadata = { title: "Quality & Weighment · FibreFlow" };

export default async function QualityPage() {
  await requirePage("quality:view");
  const db = getDb();
  const mats = new Map(db.select().from(s.materialTypes).all().map((m) => [m.id, m.name]));
  const farmers = new Map(db.select({ id: s.farmers.id, n: s.farmers.fullName }).from(s.farmers).all().map((f) => [f.id, f.n]));
  const weighments = db.select().from(s.collectionRecords).orderBy(desc(s.collectionRecords.completedAt)).all().map((c) => ({
    id: c.id, receiptNo: c.receiptNo, farmerId: c.farmerId, farmer: farmers.get(c.farmerId) ?? c.farmerId, material: mats.get(c.materialTypeId) ?? "", completedAt: c.completedAt,
    grossKg: c.grossKg, tareKg: c.tareKg, netKg: c.netKg, acceptedKg: c.acceptedKg, rejectedKg: c.rejectedKg, moisturePct: c.moisturePct, quality: c.qualityStatus, confirmed: c.farmerConfirmed, expectedQtyKg: c.expectedQtyKg,
  }));
  const inspections = db.select().from(s.qualityInspections).orderBy(desc(s.qualityInspections.inspectedAt)).all().map((i) => ({
    id: i.id, collectionId: i.collectionId, material: mats.get(i.materialTypeId) ?? "", result: i.result, inspector: i.inspector, inspectedAt: i.inspectedAt, notes: i.notes,
    params: i.results.map((r) => `${r.parameter}: ${r.value ?? "—"}${r.unit ?? ""}${r.pass === false ? " ✗" : ""}`).join(" · "), failed: i.results.filter((r) => r.pass === false).length,
  }));
  return <QualityView weighments={weighments} inspections={inspections} />;
}
