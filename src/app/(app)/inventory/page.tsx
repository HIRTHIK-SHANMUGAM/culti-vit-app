import { desc } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { can } from "@/lib/rbac";
import { lotBalanced } from "@/lib/calc";
import { getSetting } from "@/server/core";
import { InventoryView } from "./view";

export const metadata = { title: "Inventory · FibreFlow" };

export default async function InventoryPage({ searchParams }: PageProps<"/inventory">) {
  const user = await requirePage("inventory:view");
  const sp = await searchParams;
  const db = getDb();
  const mats = new Map(db.select().from(s.materialTypes).all().map((m) => [m.id, m.name]));
  const fn = new Map(db.select({ id: s.farmers.id, n: s.farmers.fullName }).from(s.farmers).all().map((f) => [f.id, f.n]));
  const prods = new Map(db.select().from(s.products).all().map((p) => [p.id, p]));
  const lots = db.select().from(s.inventoryLots).all().map((l) => ({ ...l, material: mats.get(l.materialTypeId) ?? l.materialTypeId, farmerName: l.farmerId ? fn.get(l.farmerId) ?? l.farmerId : "—", balanced: lotBalanced(l) }));
  const productLots = db.select().from(s.productLots).all().map((l) => ({ ...l, product: prods.get(l.productId)?.name ?? l.productId, unit: prods.get(l.productId)?.unit ?? "" }));
  const movements = db.select().from(s.stockMovements).orderBy(desc(s.stockMovements.at)).limit(400).all();
  const thresholds = getSetting(db, "thresholds", { lowInventoryKg: 3000 }) as { lowInventoryKg: number };
  return <InventoryView lots={lots} productLots={productLots} movements={movements} lowKg={thresholds.lowInventoryKg} focus={typeof sp.lot === "string" ? sp.lot : undefined} materials={[...mats.entries()].map(([value, label]) => ({ value, label }))} canAdjust={can(user.role, "inventory:adjust")} />;
}
