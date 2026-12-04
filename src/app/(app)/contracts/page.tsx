import { desc } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { lookups } from "@/server/queries/lookups";
import { priceSuggestions } from "@/server/queries/pricing";
import { can } from "@/lib/rbac";
import { ContractsView } from "./view";

export const metadata = { title: "Contracts & Pricing · FibreFlow" };

export default async function ContractsPage({ searchParams }: PageProps<"/contracts">) {
  const user = await requirePage("contracts:view");
  const sp = await searchParams;
  const db = getDb();
  const lk = lookups();
  const mats = new Map(lk.materials.map((m) => [m.value, m.label]));
  const fn = new Map(db.select({ id: s.farmers.id, n: s.farmers.fullName }).from(s.farmers).all().map((f) => [f.id, f.n]));
  const contracts = db.select().from(s.supplierContracts).all().map((c) => ({ ...c, farmerName: fn.get(c.farmerId) ?? c.farmerId, material: mats.get(c.materialTypeId) ?? c.materialTypeId }));
  const rates = db.select().from(s.priceRates).orderBy(desc(s.priceRates.effectiveDate)).all().map((r) => ({ ...r, material: mats.get(r.materialTypeId) ?? r.materialTypeId }));
  const history = db.select().from(s.priceHistory).orderBy(desc(s.priceHistory.changedAt)).all().map((h) => ({ ...h, label: h.entityType === "rate" ? `Official rate · ${mats.get(h.entityId) ?? h.entityId}` : `Contract ${h.entityId} · ${fn.get(contracts.find((c) => c.id === h.entityId)?.farmerId ?? "") ?? ""}` }));
  return (
    <ContractsView contracts={contracts} rates={rates} history={history} suggestions={priceSuggestions()} materials={lk.materials} farmers={lk.farmers.filter((f) => f.status === "active")}
      newFor={typeof sp.new === "string" ? sp.new : undefined} focus={typeof sp.id === "string" ? sp.id : undefined}
      perms={{ write: can(user.role, "contracts:write"), price: can(user.role, "pricing:approve") }} />
  );
}
