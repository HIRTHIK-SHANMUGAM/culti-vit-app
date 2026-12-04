import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { lookups } from "@/server/queries/lookups";
import { can } from "@/lib/rbac";
import { ExceptionDetail } from "./view";

const LINKS: Record<string, (id: string) => string> = {
  farmer: (id) => `/farmers/${id}`, order: (id) => `/procurement/${id}`, procurement_order: (id) => `/procurement/${id}`, collection: (id) => `/collections/${id}`, production_batch: (id) => `/production/${id}`,
  machine: (id) => `/machines/${id}`, inventory_lot: () => `/inventory`, product_lot: () => `/inventory?tab=products`, sales_order: (id) => `/sales/${id}`, parcel: () => `/land`, call: (id) => `/calls/${id}`, maintenance: () => `/maintenance`,
};

export default async function ExceptionPage({ params }: PageProps<"/exceptions/[id]">) {
  const user = await requirePage("exceptions:view");
  const { id } = await params;
  const db = getDb();
  const e = db.select().from(s.exceptions).where(eq(s.exceptions.id, id)).get();
  if (!e) notFound();
  const comments = db.select().from(s.exceptionComments).where(eq(s.exceptionComments.exceptionId, id)).orderBy(asc(s.exceptionComments.at)).all();
  const link = e.relatedType && e.relatedId && LINKS[e.relatedType] ? LINKS[e.relatedType](e.relatedId) : null;
  return <ExceptionDetail exception={e} comments={comments} users={lookups().users} link={link} canWrite={can(user.role, "exceptions:write")} canClose={can(user.role, "exceptions:close")} />;
}
