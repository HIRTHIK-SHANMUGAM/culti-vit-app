"use client";
import * as React from "react";
import { HardHat, Truck, Plus, Wrench, Factory, UserCheck } from "lucide-react";
import { Badge, Button, Drawer, NativeSelect, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { DataTable, IdCell, KV, Kpi, PageHeader, StatusBadge, Timeline } from "@/components/data";
import { FormDialog, useAction } from "@/components/forms";
import { useTabParam } from "@/components/data/range-filter";
import { OperatorSchema, VehicleSchema } from "@/lib/schemas";
import { fmt } from "@/lib/utils";
import { createOperatorAction, createVehicleAction, setVehicleStatusAction, updateOperatorAction } from "@/server/actions/ops";
import { VILLAGES } from "@/lib/geo";

type Op = { id: string; name: string; phone: string; roles: ("field" | "machine")[]; status: string; location: string; skills: string[] | null; joinedAt: string; assignedToday: number; upcoming: number; collections: number; collectedKg: number; shiftsToday: number; shifts: number; batches: number; vehicle: string | null; recent: { id: string; when: string; what: string; status: string }[] };
type Veh = { id: string; regNumber: string; type: string; capacityKg: number; status: string; homeOperatorId: string | null; operator: string | null; trips: number };

export function OperatorsView({ operators, vehicles, canWrite }: { operators: Op[]; vehicles: Veh[]; canWrite: boolean }) {
  const [tab, setTab] = useTabParam("operators");
  const [sel, setSel] = React.useState<Op | null>(null);
  const upd = useAction(updateOperatorAction);
  const veh = useAction(setVehicleStatusAction);
  return (
    <>
      <PageHeader title="Operator Management" description="Field collection operators and machine operators. One person may hold both roles; assignment rules check the role, status and schedule."
        actions={canWrite && <>
          <FormDialog title="Add vehicle" schema={VehicleSchema} action={createVehicleAction} trigger={<Button variant="secondary"><Truck /> Add vehicle</Button>}
            fields={[{ name: "regNumber", label: "Registration number", required: true, placeholder: "TN-38-XX-0000" }, { name: "type", label: "Type", required: true, placeholder: "Tractor trailer" }, { name: "capacityKg", label: "Capacity (kg)", type: "number", required: true }, { name: "homeOperatorId", label: "Home operator", type: "select", options: operators.filter((o) => o.roles.includes("field")).map((o) => ({ value: o.id, label: o.name })) }]} />
          <FormDialog title="Add operator" schema={OperatorSchema} action={createOperatorAction} trigger={<Button><Plus /> Add operator</Button>} defaults={{ field: true, machine: false, status: "active" }}
            fields={[{ name: "name", label: "Full name", required: true }, { name: "phone", label: "Phone", required: true }, { name: "field", label: "Field collection operator", type: "switch" }, { name: "machine", label: "Machine operator", type: "switch" },
              { name: "location", label: "Base location", type: "select", options: [{ value: "Processing Unit 1", label: "Processing Unit 1" }, ...VILLAGES.map((v) => ({ value: v.name, label: v.name }))], required: true }, { name: "status", label: "Status", type: "select", options: ["active", "on_leave", "inactive"].map((v) => ({ value: v, label: fmt.label(v) })) },
              { name: "skills", label: "Skills (comma separated)", span: 2 }]} />
        </>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Field operators" value={operators.filter((o) => o.roles.includes("field")).length} icon={<HardHat />} hint={`${operators.filter((o) => o.roles.includes("field") && o.status === "active").length} active`} />
        <Kpi label="Machine operators" value={operators.filter((o) => o.roles.includes("machine")).length} icon={<Factory />} hint={`${operators.filter((o) => o.roles.length === 2).length} hold both roles`} />
        <Kpi label="On duty today" value={operators.filter((o) => o.assignedToday + o.shiftsToday > 0).length} icon={<UserCheck />} />
        <Kpi label="Vehicles available" value={vehicles.filter((v) => v.status === "available").length} icon={<Truck />} hint={`of ${vehicles.length}`} />
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList><TabsTrigger value="operators" count={operators.length}>Operators</TabsTrigger><TabsTrigger value="vehicles" count={vehicles.length}>Vehicles</TabsTrigger></TabsList>
        <TabsContent value="operators">
          <DataTable rows={operators} rowKey={(r) => r.id} onRowClick={setSel} exportName="operators" searchKeys={["id", "name", "phone", "location"]}
            filters={[{ key: "r", label: "Role", options: [{ value: "field", label: "Field" }, { value: "machine", label: "Machine" }, { value: "both", label: "Both" }], get: (r) => (r.roles.length === 2 ? "both" : r.roles[0]) }, { key: "s", label: "Status", options: ["active", "on_leave", "inactive"].map((v) => ({ value: v, label: fmt.label(v) })), get: (r) => r.status }]}
            columns={[
              { key: "id", header: "ID", cell: (r) => <IdCell id={r.id} /> }, { key: "name", header: "Name", cell: (r) => <div><div className="font-medium text-ink">{r.name}</div><div className="text-[11.5px] text-ink-3">{r.phone}</div></div> },
              { key: "roles", header: "Roles", value: (r) => r.roles.join(", "), cell: (r) => <div className="flex gap-1">{r.roles.map((x) => <Badge key={x} tone={x === "field" ? "info" : "brand"}>{x === "field" ? "Field" : "Machine"}</Badge>)}</div> },
              { key: "location", header: "Base" }, { key: "assignedToday", header: "Today", align: "right", value: (r) => r.assignedToday + r.shiftsToday, cell: (r) => `${r.assignedToday} trips · ${r.shiftsToday} shifts` },
              { key: "upcoming", header: "Upcoming", align: "right" }, { key: "collectedKg", header: "Collected", align: "right", cell: (r) => fmt.t(r.collectedKg) }, { key: "batches", header: "Batches", align: "right" },
              { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
            ]} />
        </TabsContent>
        <TabsContent value="vehicles">
          <DataTable rows={vehicles} rowKey={(r) => r.id} exportName="vehicles" columns={[
            { key: "id", header: "ID", cell: (r) => <IdCell id={r.id} /> }, { key: "regNumber", header: "Registration", cell: (r) => <span className="font-mono">{r.regNumber}</span> }, { key: "type", header: "Type" },
            { key: "capacityKg", header: "Capacity", align: "right", cell: (r) => fmt.kg(r.capacityKg) }, { key: "operator", header: "Home operator", value: (r) => r.operator ?? "—" }, { key: "trips", header: "Trips", align: "right" },
            { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
            { key: "act", header: "", sortable: false, csv: false, cell: (r) => canWrite ? <NativeSelect aria-label="Set vehicle status" className="h-7 w-36 text-[12px]" value={r.status} disabled={veh.pending} onChange={(e) => veh.run({ id: r.id, status: e.target.value })}><option value="available">Available</option><option value="in_use">In use</option><option value="maintenance">Maintenance</option></NativeSelect> : null },
          ]} />
        </TabsContent>
      </Tabs>
      <Drawer open={!!sel} onOpenChange={(v) => !v && setSel(null)} title={sel?.name ?? ""} description={sel ? `${sel.id} · ${sel.roles.map((r) => (r === "field" ? "Field operator" : "Machine operator")).join(" + ")}` : ""}
        footer={sel && canWrite && <div className="flex w-full items-center gap-2"><span className="text-[12px] text-ink-3">Status</span><NativeSelect className="w-40" value={sel.status} disabled={upd.pending} onChange={(e) => { upd.run({ id: sel.id, status: e.target.value }); setSel({ ...sel, status: e.target.value }); }}><option value="active">Active</option><option value="on_leave">On leave</option><option value="inactive">Inactive</option></NativeSelect></div>}>
        {sel && (
          <div className="space-y-5">
            <KV items={[{ label: "Phone", value: sel.phone }, { label: "Base", value: sel.location }, { label: "Status", value: <StatusBadge status={sel.status} /> }, { label: "Joined", value: fmt.date(sel.joinedAt) }, { label: "Vehicle", value: sel.vehicle ?? "—" }, { label: "Skills", value: (sel.skills ?? []).join(", ") || "—" }, { label: "Collections completed", value: sel.collections }, { label: "Shifts worked", value: sel.shifts }]} />
            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-[12.5px] font-semibold"><Wrench className="size-3.5" /> Recent work</h4>
              <Timeline items={sel.recent.map((r) => ({ id: r.id, title: r.what, meta: `${r.id} · ${r.when}`, body: <StatusBadge status={r.status} />, tone: r.status === "completed" ? "ok" : r.status === "delayed" || r.status === "missed" ? "bad" : "info" }))} />
            </div>
          </div>
        )}
      </Drawer>
    </>
  );
}
