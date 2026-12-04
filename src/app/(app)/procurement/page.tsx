import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { lookups } from "@/server/queries/lookups";
import { can } from "@/lib/rbac";
import { sum } from "@/lib/calc";
import { ProcurementView } from "./view";

export const metadata = { title: "Procurement · FibreFlow" };

export default async function ProcurementPage() {
  const user = await requirePage("procurement:view");
  const db = getDb();
  const mats = new Map(db.select().from(s.materialTypes).all().map((m) => [m.id, m.name]));
  const allocs = db.select().from(s.orderAllocations).all();
  const cols = db.select().from(s.collectionRecords).all();
  const rates = db.select().from(s.priceRates).all().filter((r) => r.status === "active");
  const rows = db.select().from(s.procurementOrders).all().map((o) => {
    const a = allocs.filter((x) => x.orderId === o.id && !["cancelled", "declined"].includes(x.status));
    return {
      ...o, material: mats.get(o.materialTypeId) ?? o.materialTypeId, farmers: a.length,
      allocatedKg: sum(a, (x) => x.allocatedQtyKg), collectedKg: sum(cols.filter((c) => c.orderId === o.id), (c) => c.acceptedKg),
    };
  });
  return <ProcurementView rows={rows} materials={lookups().materials} rates={rates.map((r) => ({ materialTypeId: r.materialTypeId, rate: r.approvedRate }))} canWrite={can(user.role, "procurement:write")} />;
}
