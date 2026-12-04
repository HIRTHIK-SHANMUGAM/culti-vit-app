import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { productEconomics } from "@/server/queries/metrics";
import { can } from "@/lib/rbac";
import { ProductsView } from "./view";

export const metadata = { title: "Product Management · FibreFlow" };

export default async function ProductsPage() {
  const user = await requirePage("products:view");
  const eco = new Map(productEconomics().rows.map((r) => [r.id, r]));
  const products = getDb().select().from(s.products).all().map((p) => ({ ...p, produced: eco.get(p.id)?.produced ?? 0, stock: eco.get(p.id)?.stock ?? 0, costPerUnit: eco.get(p.id)?.costPerUnit ?? null, marginPct: eco.get(p.id)?.marginPct ?? null, batches: eco.get(p.id)?.batches ?? 0 }));
  return <ProductsView products={products} canWrite={can(user.role, "products:write")} />;
}
