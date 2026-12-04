import { desc } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { AuditView } from "./view";

export const metadata = { title: "Audit Log · FibreFlow" };

export default async function AuditPage() {
  await requirePage("audit:view");
  const rows = getDb().select().from(s.auditLogs).orderBy(desc(s.auditLogs.at)).limit(1500).all();
  return <AuditView rows={rows} />;
}
