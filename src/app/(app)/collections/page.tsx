import Link from "next/link";
import { Truck, Scale, BadgeCheck, AlertTriangle } from "lucide-react";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { PageHeader, Kpi } from "@/components/data";
import { Button } from "@/components/ui";
import { CollectionsTable } from "./table";

export const metadata = { title: "Collections · FibreFlow" };

export default async function CollectionsPage() {
  await requirePage("dispatch:view");
  const db = getDb();
  const fn = new Map(db.select({ id: s.farmers.id, n: s.farmers.fullName, v: s.farmers.village }).from(s.farmers).all().map((f) => [f.id, f]));
  const mats = new Map(db.select().from(s.materialTypes).all().map((m) => [m.id, m.name]));
  const asn = new Map(db.select().from(s.collectionAssignments).all().map((a) => [a.id, a]));
  const ops = new Map(db.select().from(s.operators).all().map((o) => [o.id, o.name]));
  const rows = db.select().from(s.collectionRecords).all().map((c) => ({
    ...c, farmerName: fn.get(c.farmerId)?.n ?? c.farmerId, village: fn.get(c.farmerId)?.v ?? "", material: mats.get(c.materialTypeId) ?? "", operator: ops.get(asn.get(c.assignmentId)?.operatorId ?? "") ?? "—",
    deviationPct: c.expectedQtyKg ? Math.round(((c.netKg - c.expectedQtyKg) / c.expectedQtyKg) * 1000) / 10 : 0, value: Math.round(c.acceptedKg * c.agreedRate * 100) / 100,
  }));
  return (
    <>
      <PageHeader title="Collection Management" description="Completed biomass collections with weighment, quality outcome, receipts and farmer confirmation." actions={<Link href="/dispatch"><Button><Truck /> Go to dispatch</Button></Link>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Collections" value={rows.length} icon={<Truck />} />
        <Kpi label="Accepted weight" value={rows.reduce((a, r) => a + r.acceptedKg, 0)} format="t" icon={<Scale />} hint={`${Math.round(rows.reduce((a, r) => a + r.rejectedKg, 0)).toLocaleString("en-IN")} kg rejected`} />
        <Kpi label="Farmer confirmed" value={rows.filter((r) => r.farmerConfirmed).length} icon={<BadgeCheck />} hint={`${rows.filter((r) => !r.farmerConfirmed).length} missing`} />
        <Kpi label="Weight discrepancies" value={rows.filter((r) => Math.abs(r.deviationPct) > 15).length} icon={<AlertTriangle />} tone="bad" hint="> 15% vs expected" />
      </div>
      <CollectionsTable rows={rows} />
    </>
  );
}
