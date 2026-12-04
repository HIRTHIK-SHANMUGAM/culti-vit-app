import { desc } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { CallsView } from "./view";

export const metadata = { title: "AI Calls · FibreFlow" };

export default async function CallsPage() {
  await requirePage("calls:view");
  const db = getDb();
  const names = new Map(db.select({ id: s.farmers.id, n: s.farmers.fullName }).from(s.farmers).all().map((f) => [f.id, f.n]));
  const rows = db.select().from(s.callRecords).orderBy(desc(s.callRecords.startedAt)).all().map((c) => ({
    id: c.id, phone: c.phone, callerName: c.callerName ?? "Unknown caller", farmerId: c.farmerId, farmerName: c.farmerId ? names.get(c.farmerId) ?? c.farmerId : null,
    startedAt: c.startedAt, durationSec: c.durationSec, status: c.status, isNewUser: c.isNewUser, summary: c.summary ?? "", accountResult: c.accountResult ?? "none", reviewStatus: c.reviewStatus,
  }));
  return <CallsView rows={rows} />;
}
