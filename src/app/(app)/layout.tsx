import { and, count, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requireUser } from "@/server/auth";
import { AppShell } from "@/components/shell/app-shell";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const db = getDb();
  const n = (q: { n: number } | undefined) => q?.n ?? 0;
  const counts = {
    approvals: n(db.select({ n: count() }).from(s.approvals).where(eq(s.approvals.status, "pending")).get()),
    exceptions: n(db.select({ n: count() }).from(s.exceptions).where(inArray(s.exceptions.status, ["open", "acknowledged", "in_progress", "waiting", "draft"])).get()),
    calls: n(db.select({ n: count() }).from(s.callRecords).where(and(eq(s.callRecords.reviewStatus, "pending"))).get()),
    unread: n(db.select({ n: count() }).from(s.notifications).where(eq(s.notifications.read, false)).get()),
  };
  const notifications = db.select().from(s.notifications).orderBy(desc(s.notifications.createdAt)).limit(10).all();
  return (
    <AppShell user={user} counts={counts} notifications={notifications}>
      {children}
    </AppShell>
  );
}
