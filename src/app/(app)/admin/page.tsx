import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { can } from "@/lib/rbac";
import { AdminView } from "./view";

export const metadata = { title: "Admin · FibreFlow" };

export default async function AdminPage() {
  const me = await requirePage("admin:manage");
  const db = getDb();
  const users = db.select({ id: s.users.id, name: s.users.name, email: s.users.email, role: s.users.role, title: s.users.title, status: s.users.status, lastLoginAt: s.users.lastLoginAt, createdAt: s.users.createdAt }).from(s.users).all();
  const settings = Object.fromEntries(db.select().from(s.settings).all().map((r) => [r.key, r.value]));
  const materials = db.select().from(s.materialTypes).all();
  const counts = { farmers: db.select().from(s.farmers).all().length, orders: db.select().from(s.procurementOrders).all().length, batches: db.select().from(s.productionBatches).all().length, audit: db.select().from(s.auditLogs).all().length, demo: db.select().from(s.farmers).all().filter((f) => f.isDemo).length };
  return <AdminView users={users} meId={me.id} settings={settings} materials={materials} counts={counts} canReset={can(me.role, "demo:reset")} />;
}
