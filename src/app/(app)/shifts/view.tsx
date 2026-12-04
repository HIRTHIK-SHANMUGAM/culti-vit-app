"use client";
import * as React from "react";
import { CalendarClock, Plus } from "lucide-react";
import { Button, Dialog, Field, NativeSelect, Textarea } from "@/components/ui";
import { DataTable, IdCell, PageHeader, StatusBadge } from "@/components/data";
import { FormDialog, useAction } from "@/components/forms";
import { ShiftSchema } from "@/lib/schemas";
import { fmt, todayISO } from "@/lib/utils";
import { createShiftAction, updateShiftAction } from "@/server/actions/ops";
import type * as S from "@/db/schema";

type Row = typeof S.machineShifts.$inferSelect & { operator: string; machine: string; batchCount: number; output: number };

export function ShiftsView({ shifts, operators, machines, canWrite }: { shifts: Row[]; operators: { value: string; label: string }[]; machines: { value: string; label: string }[]; canWrite: boolean }) {
  const [edit, setEdit] = React.useState<Row | null>(null);
  const [status, setStatus] = React.useState("");
  const [issues, setIssues] = React.useState("");
  const [handover, setHandover] = React.useState("");
  const upd = useAction(updateShiftAction, { onSuccess: () => setEdit(null) });
  const open = (r: Row) => { setEdit(r); setStatus(r.status); setIssues(r.issues ?? ""); setHandover(r.handoverNotes ?? ""); };
  return (
    <>
      <PageHeader title="Machine Operator Shifts" description="Who runs which machine and when. Handover notes and issues are recorded per shift."
        actions={canWrite && <FormDialog title="Schedule shift" schema={ShiftSchema} action={createShiftAction} trigger={<Button><Plus /> Schedule shift</Button>} defaults={{ date: todayISO(), startTime: "06:00", endTime: "14:00" }}
          confirmNote="Overlapping shifts for the same operator or machine are rejected."
          fields={[{ name: "machineId", label: "Machine", type: "select", options: machines, required: true }, { name: "operatorId", label: "Operator", type: "select", options: operators, required: true }, { name: "date", label: "Date", type: "date", required: true }, { name: "startTime", label: "Start", type: "time", required: true }, { name: "endTime", label: "End", type: "time", required: true }, { name: "handoverNotes", label: "Notes", type: "textarea" }]} />} />
      <DataTable rows={shifts} rowKey={(r) => r.id} exportName="shifts" initialSort={{ key: "date", dir: "desc" }} searchKeys={["operator", "machine", "id"]} onRowClick={canWrite ? open : undefined}
        filters={[{ key: "status", label: "Status", get: (r) => r.status, options: ["scheduled", "active", "completed", "missed"].map((v) => ({ value: v, label: fmt.label(v) })) }, { key: "machine", label: "Machine", get: (r) => r.machine, options: [...new Set(shifts.map((s) => s.machine))].map((v) => ({ value: v, label: v })) }]}
        columns={[{ key: "id", header: "Shift", cell: (r) => <IdCell id={r.id} /> }, { key: "date", header: "Date", cell: (r) => fmt.date(r.date) }, { key: "time", header: "Time", value: (r) => r.startTime, cell: (r) => `${r.startTime}–${r.endTime}` }, { key: "machine", header: "Machine" }, { key: "operator", header: "Operator" },
          { key: "batchCount", header: "Batches", align: "right" }, { key: "output", header: "Output", align: "right", cell: (r) => (r.output ? fmt.num(r.output) : "—") }, { key: "issues", header: "Issues", cell: (r) => <span className="line-clamp-1 max-w-52">{r.issues ?? "—"}</span> }, { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> }]} />
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)} title={`Update shift ${edit?.id ?? ""}`} description={edit ? `${edit.machine} · ${fmt.date(edit.date)} · ${edit.operator}` : undefined} size="sm"
        footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button loading={upd.pending} onClick={() => edit && upd.run({ id: edit.id, status, issues, handoverNotes: handover })}>Save</Button></>}>
        <div className="space-y-3">
          <Field label="Status"><NativeSelect value={status} onChange={(e) => setStatus(e.target.value)}>{["scheduled", "active", "completed", "missed"].map((v) => <option key={v} value={v}>{fmt.label(v)}</option>)}</NativeSelect></Field>
          <Field label="Issues"><Textarea rows={2} value={issues} onChange={(e) => setIssues(e.target.value)} /></Field>
          <Field label="Handover notes"><Textarea rows={2} value={handover} onChange={(e) => setHandover(e.target.value)} /></Field>
        </div>
      </Dialog>
    </>
  );
}
