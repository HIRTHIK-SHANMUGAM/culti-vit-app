"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Route, CalendarDays, ListChecks, Truck, Sparkles, PlayCircle, AlertTriangle, CheckCircle2, XCircle, Inbox, MapPin } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Menu, MenuContent, MenuItem, MenuTrigger, Segmented } from "@/components/ui";
import { DataTable, IdCell, Kpi, PageHeader, StatusBadge } from "@/components/data";
import { FormDialog, useAction } from "@/components/forms";
import { GeoMap } from "@/components/maps";
import { AssignmentSchema, CompletionSchema } from "@/lib/schemas";
import { addDays, fmt, todayISO, cn } from "@/lib/utils";
import { completeCollectionAction, createAssignmentAction, setAssignmentStatusAction } from "@/server/actions/ops";

type Asn = { id: string; orderId: string; allocationId: string | null; farmerId: string; farmId: string | null; operatorId: string | null; vehicleId: string | null; scheduledDate: string; scheduledTime: string; expectedQtyKg: number; destination: string; status: string; farmerName: string; village: string; material: string; operator: string; vehicle: string; lat: number; lng: number; km: number };
type Pend = { id: string; orderId: string; farmerId: string; farmId: string | null; allocatedQtyKg: number; acceptedQtyKg: number; deliveredQtyKg: number; status: string; farmerName: string; village: string; material: string; requiredDate: string; priority: string; estCollectionDate: string | null; lat: number; lng: number; km: number };
type Op = { id: string; name: string; field: boolean; status: string; location: string };
type Veh = { id: string; regNumber: string; type: string; capacityKg: number; status: string };

const STATUS_COLOR: Record<string, string> = { scheduled: "#257de0", in_progress: "#6a4ce2", delayed: "#c2312d", completed: "#0f9f6e", unassigned: "#f2a600" };

export function DispatchView({ assignments, pending, plant, operators, vehicles, canWrite, autoAssign }: { assignments: Asn[]; pending: Pend[]; plant: { lat: number; lng: number; name: string }; operators: Op[]; vehicles: Veh[]; canWrite: boolean; autoAssign?: string }) {
  const router = useRouter();
  const today = todayISO();
  const [view, setView] = React.useState<"map" | "schedule" | "tasks">("map");
  const [assignFor, setAssignFor] = React.useState<Pend | null>(() => pending.find((p) => p.id === autoAssign) ?? null);
  const [complete, setComplete] = React.useState<Asn | null>(null);
  const st = useAction(setAssignmentStatusAction);
  const active = assignments.filter((a) => ["scheduled", "in_progress", "delayed"].includes(a.status));
  const fieldOps = operators.filter((o) => o.field);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 1));

  const actions = (a: Asn) => canWrite && ["scheduled", "in_progress", "delayed"].includes(a.status) ? (
    <Menu>
      <MenuTrigger asChild><Button size="sm" variant="ghost" loading={st.pending} onClick={(e) => e.stopPropagation()}>Update</Button></MenuTrigger>
      <MenuContent>
        {a.status !== "in_progress" && <MenuItem onSelect={() => st.run({ id: a.id, status: "in_progress" })}><PlayCircle className="size-3.5" /> Start trip</MenuItem>}
        <MenuItem onSelect={() => setComplete(a)}><CheckCircle2 className="size-3.5" /> Complete collection…</MenuItem>
        {a.status !== "delayed" && <MenuItem onSelect={() => st.run({ id: a.id, status: "delayed", note: "Marked delayed by dispatcher" })}><AlertTriangle className="size-3.5" /> Mark delayed</MenuItem>}
        <MenuItem danger onSelect={() => st.run({ id: a.id, status: "cancelled", note: "Cancelled by dispatcher" })}><XCircle className="size-3.5" /> Cancel assignment</MenuItem>
      </MenuContent>
    </Menu>
  ) : null;

  return (
    <>
      <PageHeader title="Dispatch & Scheduling" description="Assign field operators and vehicles to accepted farmer allocations, track trips and record completed collections."
        actions={<><Link href="/agents/dispatch"><Button variant="secondary"><Sparkles /> Plan with Dispatch Agent</Button></Link><Segmented value={view} onChange={setView} options={[{ value: "map", label: <><MapPin /> Map</> }, { value: "schedule", label: <><CalendarDays /> Schedule</> }, { value: "tasks", label: <><ListChecks /> Tasks</> }]} /></>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Awaiting assignment" value={pending.length} icon={<Inbox />} tone="warn" hint={fmt.t(pending.reduce((a, p) => a + (p.acceptedQtyKg || p.allocatedQtyKg) - p.deliveredQtyKg, 0))} />
        <Kpi label="Scheduled today" value={active.filter((a) => a.scheduledDate === today).length} icon={<CalendarDays />} />
        <Kpi label="In progress" value={assignments.filter((a) => a.status === "in_progress").length} icon={<Truck />} tone="info" />
        <Kpi label="Delayed" value={assignments.filter((a) => a.status === "delayed").length} icon={<AlertTriangle />} tone="bad" />
        <Kpi label="Vehicles free" value={vehicles.filter((v) => v.status === "available").length} icon={<Route />} hint={`of ${vehicles.length}`} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0">
          {view === "map" && (
            <Card>
              <CardHeader title="Collection map" description="Plant, farms awaiting assignment and planned routes (straight-line, not road routing)" icon={<Route />} />
              <CardBody>
                <GeoMap height={560} layers={{
                  plant,
                  lines: active.map((a) => ({ id: "l" + a.id, positions: [[plant.lat, plant.lng], [a.lat, a.lng]] as [number, number][], color: STATUS_COLOR[a.status], dashed: a.status === "scheduled", label: `${a.id} · ${a.operator} · ${a.vehicle}` })),
                  markers: [
                    ...pending.map((p) => ({ id: "p" + p.id, lat: p.lat, lng: p.lng, color: STATUS_COLOR.unassigned, radius: 8, label: `Awaiting: ${p.farmerName} · ${fmt.kg((p.acceptedQtyKg || p.allocatedQtyKg) - p.deliveredQtyKg)}`, onClick: () => canWrite && setAssignFor(p) })),
                    ...active.map((a) => ({ id: a.id, lat: a.lat, lng: a.lng, color: STATUS_COLOR[a.status], kind: a.status === "in_progress" ? ("vehicle" as const) : ("point" as const), label: `${a.farmerName} · ${a.scheduledDate} ${a.scheduledTime} · ${fmt.label(a.status)}` })),
                  ],
                }} legend={[{ label: "Awaiting assignment", color: STATUS_COLOR.unassigned }, { label: "Scheduled", color: STATUS_COLOR.scheduled }, { label: "In progress", color: STATUS_COLOR.in_progress }, { label: "Delayed", color: STATUS_COLOR.delayed }]} />
              </CardBody>
            </Card>
          )}
          {view === "schedule" && (
            <Card>
              <CardHeader title="Operator schedule" description="Yesterday to five days ahead" icon={<CalendarDays />} />
              <div className="scrollbar-thin overflow-x-auto">
                <table className="w-full min-w-[860px] border-collapse text-[12px]">
                  <thead><tr className="border-y border-line bg-surface-2"><th className="w-40 px-3 py-2 text-left font-medium text-ink-3">Operator</th>{days.map((d) => <th key={d} className={cn("px-2 py-2 text-left font-medium", d === today ? "text-emerald-strong" : "text-ink-3")}>{d === today ? "Today" : fmt.dateShort(d)}</th>)}</tr></thead>
                  <tbody>
                    {fieldOps.map((o) => (
                      <tr key={o.id} className="border-b border-line/70 align-top">
                        <td className="px-3 py-2"><div className="font-medium text-ink">{o.name}</div><StatusBadge status={o.status} /></td>
                        {days.map((d) => (
                          <td key={d} className={cn("px-1.5 py-1.5", d === today && "bg-emerald-soft/30")}>
                            <div className="space-y-1">
                              {o.status === "on_leave" && <div className="rounded-md bg-sunken px-2 py-1 text-[11px] text-ink-3">On leave</div>}
                              {assignments.filter((a) => a.operatorId === o.id && a.scheduledDate === d && a.status !== "cancelled").map((a) => (
                                <button key={a.id} onClick={() => a.status !== "completed" && canWrite && setComplete(a)} className="block w-full rounded-md border-l-[3px] bg-surface-2 px-2 py-1 text-left hover:bg-sunken" style={{ borderColor: STATUS_COLOR[a.status] }}>
                                  <div className="font-medium text-ink">{a.scheduledTime} · {a.farmerName.split(" ")[0]}</div>
                                  <div className="text-[10.5px] text-ink-3">{fmt.kg(a.expectedQtyKg)} · {fmt.label(a.status)}</div>
                                </button>
                              ))}
                            </div>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
          {view === "tasks" && (
            <DataTable rows={assignments} rowKey={(r) => r.id} exportName="assignments" initialSort={{ key: "scheduledDate", dir: "desc" }} searchKeys={["id", "farmerName", "operator", "vehicle", "orderId", "village"]}
              filters={[{ key: "s", label: "Status", options: ["scheduled", "in_progress", "delayed", "completed", "cancelled"].map((v) => ({ value: v, label: fmt.label(v) })), get: (r) => r.status }, { key: "o", label: "Operator", options: fieldOps.map((o) => ({ value: o.name, label: o.name })), get: (r) => r.operator }]}
              columns={[
                { key: "id", header: "Assignment", cell: (r) => <IdCell id={r.id} /> }, { key: "farmerName", header: "Farmer", cell: (r) => <div><Link href={`/farmers/${r.farmerId}`} className="font-medium text-ink hover:underline">{r.farmerName}</Link><div className="text-[11px] text-ink-3">{r.village} · {r.km} km</div></div> },
                { key: "orderId", header: "Order", cell: (r) => <IdCell id={r.orderId} href={`/procurement/${r.orderId}`} /> }, { key: "material", header: "Material", hideOnMobile: true },
                { key: "scheduledDate", header: "When", value: (r) => `${r.scheduledDate} ${r.scheduledTime}`, cell: (r) => `${fmt.dateShort(r.scheduledDate)} ${r.scheduledTime}` },
                { key: "operator", header: "Operator" }, { key: "vehicle", header: "Vehicle", cell: (r) => <span className="font-mono text-[12px]">{r.vehicle}</span> },
                { key: "expectedQtyKg", header: "Expected", align: "right", cell: (r) => fmt.kg(r.expectedQtyKg) }, { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
                { key: "act", header: "", sortable: false, csv: false, cell: actions },
              ]} />
          )}
        </div>
        <aside className="space-y-5">
          <Card>
            <CardHeader title="Awaiting assignment" description="Accepted allocations without a collection" icon={<Inbox />} action={<Badge tone="warn">{pending.length}</Badge>} />
            <div className="max-h-[360px] divide-y divide-line overflow-y-auto border-t border-line scrollbar-thin">
              {pending.length === 0 && <p className="p-5 text-[12.5px] text-ink-3">All accepted allocations are scheduled.</p>}
              {pending.sort((a, b) => (a.requiredDate < b.requiredDate ? -1 : 1)).map((p) => (
                <div key={p.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[12.5px] font-medium">{p.farmerName}{p.priority === "urgent" && <Badge tone="bad">Urgent</Badge>}{p.status === "sent" && <Badge tone="neutral">Awaiting farmer</Badge>}</div>
                    <div className="text-[11.5px] text-ink-3">{p.material} · {fmt.kg((p.acceptedQtyKg || p.allocatedQtyKg) - p.deliveredQtyKg)} · {p.km} km · by {fmt.dateShort(p.requiredDate)}</div>
                  </div>
                  {canWrite && <Button size="sm" variant="secondary" onClick={() => setAssignFor(p)}>Assign</Button>}
                </div>
              ))}
            </div>
          </Card>
          <Card>
            <CardHeader title="Today's trips" icon={<Truck />} />
            <div className="divide-y divide-line border-t border-line">
              {active.filter((a) => a.scheduledDate <= today).length === 0 && <p className="p-5 text-[12.5px] text-ink-3">No open trips for today.</p>}
              {active.filter((a) => a.scheduledDate <= today).map((a) => (
                <div key={a.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="size-2 rounded-full" style={{ background: STATUS_COLOR[a.status] }} />
                  <div className="min-w-0 flex-1"><div className="text-[12.5px] font-medium">{a.scheduledTime} · {a.farmerName}</div><div className="text-[11.5px] text-ink-3">{a.operator} · {a.vehicle} · {fmt.label(a.status)}{a.scheduledDate < today ? ` · since ${fmt.dateShort(a.scheduledDate)}` : ""}</div></div>
                  {actions(a)}
                </div>
              ))}
            </div>
          </Card>
        </aside>
      </div>

      {assignFor && (
        <FormDialog open onOpenChange={(v) => !v && setAssignFor(null)} title={`Assign collection — ${assignFor.farmerName}`} description={`${assignFor.material} · order ${assignFor.orderId} · ${assignFor.km} km from plant`} schema={AssignmentSchema} action={createAssignmentAction}
          defaults={{ orderId: assignFor.orderId, allocationId: assignFor.id, farmerId: assignFor.farmerId, farmId: assignFor.farmId, scheduledDate: addDays(today, 1), scheduledTime: "08:00", expectedQtyKg: Math.round((assignFor.acceptedQtyKg || assignFor.allocatedQtyKg) - assignFor.deliveredQtyKg), destination: "Processing Unit 1" }}
          confirmNote={<>The server checks the operator&apos;s field role and status, vehicle capacity and maintenance status, and schedule clashes.{assignFor.status === "sent" && <b className="block text-warn">The farmer has not yet accepted this allocation.</b>}</>}
          fields={[
            { name: "operatorId", label: "Field operator", type: "select", required: true, options: fieldOps.map((o) => ({ value: o.id, label: `${o.name}${o.status !== "active" ? ` (${fmt.label(o.status)})` : ""} · ${o.location}` })) },
            { name: "vehicleId", label: "Vehicle", type: "select", required: true, options: vehicles.map((v) => ({ value: v.id, label: `${v.regNumber} · ${fmt.kg(v.capacityKg)}${v.status !== "available" ? ` (${fmt.label(v.status)})` : ""}` })) },
            { name: "scheduledDate", label: "Date", type: "date", required: true }, { name: "scheduledTime", label: "Time", type: "time", required: true },
            { name: "expectedQtyKg", label: "Expected quantity (kg)", type: "number", required: true }, { name: "destination", label: "Destination" },
          ]} submitLabel="Assign" onDone={() => setAssignFor(null)} />
      )}
      {complete && (
        <FormDialog open size="lg" onOpenChange={(v) => !v && setComplete(null)} title={`Complete collection ${complete.id}`} description={`${complete.farmerName} · expected ${fmt.kg(complete.expectedQtyKg)} · ${complete.material}`} schema={CompletionSchema} action={completeCollectionAction}
          defaults={{ assignmentId: complete.id, arrivalAt: `${complete.scheduledDate}T${complete.scheduledTime}`, completedAt: `${complete.scheduledDate}T${String(Number(complete.scheduledTime.slice(0, 2)) + 2).padStart(2, "0")}${complete.scheduledTime.slice(2)}`, tareKg: 0, rejectedKg: 0, farmerConfirmed: true }}
          confirmNote="Creates the collection receipt, an inventory lot, a quality inspection and the farmer's supply credit. Weight differences over 15% and missing farmer confirmation raise exceptions automatically."
          fields={[
            { name: "arrivalAt", label: "Arrived at farm", type: "datetime-local", required: true }, { name: "completedAt", label: "Completed at", type: "datetime-local", required: true },
            { name: "grossKg", label: "Gross weight (kg)", type: "number", required: true }, { name: "tareKg", label: "Tare weight (kg)", type: "number", required: true },
            { name: "rejectedKg", label: "Rejected (kg)", type: "number", required: true, hint: "Quality rejection at the farm gate" }, { name: "moisturePct", label: "Moisture (%)", type: "number", step: "0.1" },
            { name: "foreignMatterPct", label: "Foreign matter (%)", type: "number", step: "0.1" }, { name: "farmerConfirmed", label: "Farmer confirmed quantity", type: "switch" },
            { name: "notes", label: "Notes", type: "textarea" },
          ]} submitLabel="Complete & issue receipt" onDone={(d) => { setComplete(null); const id = (d as { id: string }).id; router.push(`/collections/${id}`); }} />
      )}
    </>
  );
}
