"use client";
import * as React from "react";
import { Bot, Plus, ShieldAlert, TriangleAlert } from "lucide-react";
import { Badge, Button, DemoTag } from "@/components/ui";
import { ActionButton, FormDialog } from "@/components/forms";
import { DataTable, IdCell, Kpi, PageHeader, StatusBadge } from "@/components/data";
import { useTabParam } from "@/components/data/range-filter";
import { Segmented } from "@/components/ui";
import { ExceptionSchema } from "@/lib/schemas";
import { fmt, todayISO } from "@/lib/utils";
import { createExceptionAction, promoteDraftExceptionAction } from "@/server/actions/ops";
import type * as S from "@/db/schema";

type E = typeof S.exceptions.$inferSelect;
export const SEVERITY_TONE = { low: "neutral", medium: "warn", high: "bad", critical: "bad" } as const;
export function SeverityBadge({ severity }: { severity: string }) {
  return <Badge tone={SEVERITY_TONE[severity as keyof typeof SEVERITY_TONE] ?? "neutral"} dot>{severity === "critical" ? "▲ Critical" : fmt.label(severity)}</Badge>;
}
const CATS = ["farmer_land", "procurement", "collection", "inventory", "machinery", "finance", "ai"];

export function ExceptionsView({ rows, users, canWrite }: { rows: E[]; users: { value: string; label: string }[]; canWrite: boolean }) {
  const [view, setView] = useTabParam("open");
  const shown = rows.filter((r) => (view === "open" ? !["resolved", "closed"].includes(r.status) && r.status !== "draft" : view === "drafts" ? r.status === "draft" : view === "done" ? ["resolved", "closed"].includes(r.status) : true));
  const open = rows.filter((r) => !["resolved", "closed", "draft"].includes(r.status));
  const drafts = rows.filter((r) => r.status === "draft");
  const serious = open.filter((r) => ["high", "critical"].includes(r.severity));
  const overdue = open.filter((r) => r.dueDate && r.dueDate < todayISO());
  return (
    <>
      <PageHeader title="Exception Center" description="Operational problems found by rules, AI agents or administrators — tracked from open to closed."
        actions={canWrite && <FormDialog title="Open exception" schema={ExceptionSchema} action={createExceptionAction} trigger={<Button><Plus /> New exception</Button>} defaults={{ severity: "medium", category: "procurement" }}
          fields={[{ name: "title", label: "Title", required: true, span: 2 }, { name: "category", label: "Category", type: "select", required: true, options: CATS.map((v) => ({ value: v, label: fmt.label(v) })) }, { name: "severity", label: "Severity", type: "select", required: true, options: ["low", "medium", "high", "critical"].map((v) => ({ value: v, label: fmt.label(v) })) }, { name: "description", label: "Description", type: "textarea", required: true }, { name: "relatedType", label: "Related record type" }, { name: "relatedId", label: "Related ID" }, { name: "assignedTo", label: "Assign to", type: "select", options: users }, { name: "dueDate", label: "Due date", type: "date" }]} />} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Open" value={open.length} icon={<TriangleAlert />} />
        <Kpi label="High / critical" value={serious.length} icon={<ShieldAlert />} tone={serious.length ? "bad" : undefined} />
        <Kpi label="Overdue" value={overdue.length} tone={overdue.length ? "warn" : undefined} />
        <Kpi label="AI drafts to review" value={drafts.length} icon={<Bot />} tag={<DemoTag kind="SIMULATED" />} tone={drafts.length ? "info" : undefined} />
      </div>
      <DataTable rows={shown} rowKey={(r) => r.id} exportName="exceptions" rowHref={(r) => `/exceptions/${r.id}`} searchKeys={["title", "id", "relatedId", "description"]} initialSort={{ key: "createdAt", dir: "desc" }}
        toolbar={<Segmented value={view} onChange={setView} options={[{ value: "open", label: `Open (${open.length})` }, { value: "drafts", label: `AI drafts (${drafts.length})` }, { value: "done", label: "Resolved" }, { value: "all", label: "All" }]} />}
        filters={[{ key: "severity", label: "Severity", get: (r) => r.severity, options: ["critical", "high", "medium", "low"].map((v) => ({ value: v, label: fmt.label(v) })) }, { key: "category", label: "Category", get: (r) => r.category, options: CATS.map((v) => ({ value: v, label: fmt.label(v) })) }]}
        columns={[{ key: "id", header: "ID", cell: (r) => <IdCell id={r.id} /> }, { key: "title", header: "Exception", cell: (r) => <span className="line-clamp-2 max-w-md font-medium">{r.title}</span> }, { key: "category", header: "Category", value: (r) => fmt.label(r.category) }, { key: "severity", header: "Severity", cell: (r) => <SeverityBadge severity={r.severity} /> },
          { key: "source", header: "Source", cell: (r) => (r.source === "agent" ? <Badge tone="brand">AI agent</Badge> : r.source === "system" ? "Rule" : "Admin") }, { key: "assignedTo", header: "Assigned", cell: (r) => r.assignedTo ?? "—" }, { key: "dueDate", header: "Due", cell: (r) => (r.dueDate ? <span className={r.dueDate < todayISO() && !["resolved", "closed"].includes(r.status) ? "text-bad" : ""}>{fmt.date(r.dueDate)}</span> : "—") }, { key: "createdAt", header: "Opened", cell: (r) => fmt.date(r.createdAt) },
          { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
          { key: "act", header: "", csv: false, sortable: false, align: "right", cell: (r) => canWrite && r.status === "draft" ? <span className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}><ActionButton action={promoteDraftExceptionAction} input={{ id: r.id }} variant="secondary">Confirm</ActionButton><ActionButton action={promoteDraftExceptionAction} input={{ id: r.id, discard: true }} variant="ghost">Discard</ActionButton></span> : null }]} />
    </>
  );
}
