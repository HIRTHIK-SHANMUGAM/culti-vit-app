"use client";
import * as React from "react";
import { Bot, Cog, UserRound } from "lucide-react";
import { Badge, Drawer } from "@/components/ui";
import { DataTable, IdCell, KV, PageHeader } from "@/components/data";
import { fmt } from "@/lib/utils";
import type * as S from "@/db/schema";

type R = typeof S.auditLogs.$inferSelect;
const ICON = { admin: <UserRound className="size-3.5" />, agent: <Bot className="size-3.5" />, system: <Cog className="size-3.5" /> } as const;
const json = (v: unknown) => (v == null ? "—" : JSON.stringify(v, null, 2));

export function AuditView({ rows }: { rows: R[] }) {
  const [sel, setSel] = React.useState<R | null>(null);
  const uniq = (f: (r: R) => string) => [...new Set(rows.map(f))].sort().map((v) => ({ value: v, label: fmt.label(v) }));
  return (
    <>
      <PageHeader title="Audit Log" description={`Immutable record of every change, by administrators, AI agents and the system. Latest ${rows.length} entries.`} />
      <DataTable rows={rows} rowKey={(r) => r.id} exportName="audit-log" onRowClick={setSel} searchKeys={["actor", "action", "entityId", "note"]} initialSort={{ key: "at", dir: "desc" }} pageSize={20}
        filters={[{ key: "type", label: "Actor type", get: (r) => r.actorType, options: uniq((r) => r.actorType) }, { key: "entity", label: "Entity", get: (r) => r.entityType, options: uniq((r) => r.entityType) }]}
        columns={[{ key: "at", header: "Time", cell: (r) => fmt.dateTime(r.at) }, { key: "actor", header: "Actor", cell: (r) => <span className="inline-flex items-center gap-1.5">{ICON[r.actorType as keyof typeof ICON]}{r.actor}</span> }, { key: "actorType", header: "Type", cell: (r) => <Badge tone={r.actorType === "agent" ? "brand" : "neutral"}>{fmt.label(r.actorType)}</Badge> },
          { key: "action", header: "Action", cell: (r) => <span className="font-mono text-[12px]">{r.action}</span> }, { key: "entityType", header: "Entity", value: (r) => fmt.label(r.entityType) }, { key: "entityId", header: "Record", cell: (r) => (r.entityId ? <IdCell id={r.entityId} /> : "—") }, { key: "note", header: "Note", cell: (r) => <span className="line-clamp-1 max-w-64 text-ink-3">{r.note ?? ""}</span> }]} />
      <Drawer open={!!sel} onOpenChange={(o) => !o && setSel(null)} title={sel?.action ?? ""} description={sel ? `${sel.entityType} ${sel.entityId ?? ""}` : undefined}>
        {sel && <div className="space-y-4"><KV cols={2} items={[{ label: "Time", value: fmt.dateTime(sel.at) }, { label: "Actor", value: `${sel.actor} (${sel.actorType})` }, { label: "Entity", value: `${sel.entityType} ${sel.entityId ?? ""}` }, { label: "Note", value: sel.note ?? "—" }]} />
          <div className="grid gap-3 sm:grid-cols-2"><div><div className="mb-1 text-[12px] font-semibold text-ink-2">Before</div><pre className="scrollbar-thin max-h-80 overflow-auto rounded-lg bg-surface-2 p-3 text-[11px]">{json(sel.before)}</pre></div><div><div className="mb-1 text-[12px] font-semibold text-ink-2">After</div><pre className="scrollbar-thin max-h-80 overflow-auto rounded-lg bg-surface-2 p-3 text-[11px]">{json(sel.after)}</pre></div></div></div>}
      </Drawer>
    </>
  );
}
