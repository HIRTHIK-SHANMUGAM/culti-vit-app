import { desc } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { lookups } from "@/server/queries/lookups";
import { can } from "@/lib/rbac";
import { ExceptionsView } from "./view";

export const metadata = { title: "Exception Center · FibreFlow" };

export default async function ExceptionsPage() {
  const user = await requirePage("exceptions:view");
  const rows = getDb().select().from(s.exceptions).orderBy(desc(s.exceptions.createdAt)).all();
  return <ExceptionsView rows={rows} users={lookups().users} canWrite={can(user.role, "exceptions:write")} />;
}
