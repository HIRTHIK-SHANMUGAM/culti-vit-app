import { NextResponse, type NextRequest } from "next/server";
import { like, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { getSessionUser } from "@/server/auth";
import { can } from "@/lib/rbac";

/** Global search across farmer IDs/names, orders, machines, batches, products and transaction references. */
export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 2) return NextResponse.json({ results: [] });
  const p = `%${q}%`;
  const db = getDb();
  const out: { type: string; id: string; title: string; subtitle: string; href: string }[] = [];
  if (can(user.role, "farmers:view"))
    for (const r of db.select().from(s.farmers).where(or(like(s.farmers.id, p), like(s.farmers.fullName, p), like(s.farmers.phone, p), like(s.farmers.village, p))).limit(6).all())
      out.push({ type: "Farmers", id: r.id, title: r.fullName, subtitle: `${r.village} · ${r.phone}`, href: `/farmers/${r.id}` });
  if (can(user.role, "procurement:view"))
    for (const r of db.select().from(s.procurementOrders).where(or(like(s.procurementOrders.id, p), like(s.procurementOrders.notes, p))).limit(5).all())
      out.push({ type: "Procurement orders", id: r.id, title: `${(r.requiredQtyKg / 1000).toFixed(1)} t ${r.materialTypeId.replace("MAT-", "")}`, subtitle: r.status.replace(/_/g, " "), href: `/procurement/${r.id}` });
  if (can(user.role, "production:view")) {
    for (const r of db.select().from(s.machines).where(or(like(s.machines.id, p), like(s.machines.name, p))).limit(4).all())
      out.push({ type: "Machines", id: r.id, title: r.name, subtitle: r.status, href: `/machines/${r.id}` });
    for (const r of db.select().from(s.productionBatches).where(like(s.productionBatches.id, p)).limit(5).all())
      out.push({ type: "Production batches", id: r.id, title: `${r.inputQtyKg} kg input`, subtitle: r.status.replace(/_/g, " "), href: `/production/${r.id}` });
  }
  if (can(user.role, "products:view"))
    for (const r of db.select().from(s.products).where(or(like(s.products.id, p), like(s.products.name, p))).limit(4).all())
      out.push({ type: "Products", id: r.id, title: r.name, subtitle: r.category, href: `/products/${r.id}` });
  if (can(user.role, "sales:view"))
    for (const r of db.select().from(s.salesOrders).where(or(like(s.salesOrders.id, p), like(s.salesOrders.invoiceRef, p))).limit(4).all())
      out.push({ type: "Sales orders", id: r.id, title: r.invoiceRef ?? "Not invoiced", subtitle: r.status, href: `/sales/${r.id}` });
  if (can(user.role, "finance:view"))
    for (const r of db.select().from(s.payments).where(or(like(s.payments.id, p), like(s.payments.reference, p))).limit(5).all())
      out.push({ type: "Transactions", id: r.id, title: `₹${r.amount.toLocaleString("en-IN")} ${r.partyType} payment`, subtitle: r.reference, href: r.partyType === "farmer" ? `/farmers/${r.partyId}?tab=finance` : `/sales/${r.salesOrderId ?? ""}` });
  if (can(user.role, "dispatch:view"))
    for (const r of db.select().from(s.collectionRecords).where(or(like(s.collectionRecords.id, p), like(s.collectionRecords.receiptNo, p))).limit(4).all())
      out.push({ type: "Collections", id: r.id, title: `${r.acceptedKg} kg accepted`, subtitle: r.receiptNo, href: `/collections/${r.id}` });
  if (can(user.role, "exceptions:view"))
    for (const r of db.select().from(s.exceptions).where(or(like(s.exceptions.id, p), like(s.exceptions.title, p))).limit(4).all())
      out.push({ type: "Exceptions", id: r.id, title: r.title, subtitle: r.status, href: `/exceptions/${r.id}` });
  return NextResponse.json({ results: out });
}
