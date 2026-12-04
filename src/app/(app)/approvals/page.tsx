import { desc } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { can, APPROVAL_PERMISSION } from "@/lib/rbac";
import { ApprovalsView } from "./view";

export const metadata = { title: "Notifications & Approvals · FibreFlow" };

export default async function ApprovalsPage({ searchParams }: PageProps<"/approvals">) {
  const user = await requirePage("approvals:view");
  const sp = await searchParams;
  const db = getDb();
  const approvals = db.select().from(s.approvals).orderBy(desc(s.approvals.createdAt)).all().map((a) => ({ ...a, canDecide: can(user.role, "approvals:decide") && (!APPROVAL_PERMISSION[a.actionType] || can(user.role, APPROVAL_PERMISSION[a.actionType])) }));
  const notifications = db.select().from(s.notifications).orderBy(desc(s.notifications.createdAt)).limit(100).all();
  return <ApprovalsView approvals={approvals} notifications={notifications} focus={typeof sp.id === "string" ? sp.id : undefined} />;
}
