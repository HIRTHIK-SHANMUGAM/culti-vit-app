"use client";
import * as React from "react";
import { Check, Database, KeyRound, Plus, RotateCcw, ShieldCheck } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, DemoTag, Field, Input, NativeSelect, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { DataTable, IdCell, KV, PageHeader, StatusBadge } from "@/components/data";
import { ConfirmButton, FormDialog, useAction } from "@/components/forms";
import { useTabParam } from "@/components/data/range-filter";
import { PERMISSIONS, ROLES, ROLE_PERMISSIONS, type Role } from "@/lib/rbac";
import { fmt } from "@/lib/utils";
import { z } from "zod";
import { createAdminUser, createMaterial, resetDemoData, setUserStatus, updateSetting } from "@/server/actions/system";
import type * as S from "@/db/schema";

type U = { id: string; name: string; email: string; role: string; title: string | null; status: string; lastLoginAt: string | null; createdAt: string };
const roleOpts = Object.entries(ROLES).map(([value, r]) => ({ value, label: r.label }));
const UserForm = z.object({ name: z.string().trim().min(2, "Name is required"), email: z.string().trim().toLowerCase().email("Invalid email"), role: z.string().min(1, "Select a role"), title: z.string().optional() });
const MatForm = z.object({ name: z.string().trim().min(2, "Name is required"), category: z.string().min(2, "Category is required"), description: z.string().optional() });

const SETTING_GROUPS: { key: "thresholds" | "tariff" | "pricingRules"; title: string; description: string; labels: Record<string, string> }[] = [
  { key: "thresholds", title: "Alert thresholds", description: "Used by exception rules and the maintenance rule engine.", labels: { weightDiscrepancyPct: "Weight discrepancy %", landAreaDiscrepancyPct: "Land area discrepancy %", lowInventoryKg: "Low inventory (kg)", maintenanceHoursWarning: "Maintenance warning (hours)", maintenanceDaysWarning: "Maintenance warning (days)", farmerPaymentOverdueDays: "Farmer payment overdue (days)" } },
  { key: "tariff", title: "Cost tariffs", description: "Defaults for production cost entry.", labels: { electricityPerKwh: "Electricity ₹ / kWh", labourPerOperatorHour: "Labour ₹ / operator hour" } },
  { key: "pricingRules", title: "Pricing rules", description: "Inputs to the transparent price-suggestion formula.", labels: { supplyElasticity: "Supply elasticity", moistureBaseline: "Moisture baseline %", moisturePenaltyPerPct: "Moisture penalty ₹/kg per %", maxChangePct: "Max change per revision %", transportCostPerKgPerKm: "Transport ₹ / kg / km" } },
];

function SettingCard({ group, value }: { group: (typeof SETTING_GROUPS)[number]; value: Record<string, number> }) {
  const [vals, setVals] = React.useState<Record<string, string>>(() => Object.fromEntries(Object.entries(value).map(([k, v]) => [k, String(v)])));
  const save = useAction(updateSetting);
  const dirty = Object.entries(vals).some(([k, v]) => Number(v) !== value[k]);
  const invalid = Object.values(vals).some((v) => v === "" || !Number.isFinite(Number(v)) || Number(v) < 0);
  return (
    <Card><CardHeader title={group.title} description={group.description} />
      <CardBody className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">{Object.keys(value).map((k) => <Field key={k} label={group.labels[k] ?? k}><Input type="number" min="0" step="any" value={vals[k] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} /></Field>)}</div>
        <div className="flex justify-end"><Button disabled={!dirty || invalid} loading={save.pending} onClick={() => save.run({ key: group.key, value: Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, Number(v)])) })}><Check /> Save</Button></div>
      </CardBody></Card>
  );
}

export function AdminView({ users, meId, settings, materials, counts, canReset }: { users: U[]; meId: string; settings: Record<string, unknown>; materials: (typeof S.materialTypes.$inferSelect)[]; counts: Record<string, number>; canReset: boolean }) {
  const [tab, setTab] = useTabParam("users");
  const [role, setRole] = React.useState<Role>("super_admin");
  const status = useAction(setUserStatus);
  const [confirm, setConfirm] = React.useState("");
  const reset = useAction(async (i: unknown) => { const r = await resetDemoData((i as { c: string }).c); return r.ok ? { ok: true as const, data: null, message: "Demo data reset" } : { ok: false as const, error: r.error }; }, { onSuccess: () => setConfirm("") });
  const perms = new Set<string>(ROLE_PERMISSIONS[role]);
  const modules = [...new Set(PERMISSIONS.map((p) => p.split(":")[0]))];
  return (
    <>
      <PageHeader title="Admin" description="Users, roles, thresholds, master data and demo-data controls." />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList><TabsTrigger value="users" count={users.length}>Users</TabsTrigger><TabsTrigger value="roles">Roles & permissions</TabsTrigger><TabsTrigger value="settings">Settings</TabsTrigger><TabsTrigger value="materials" count={materials.length}>Materials</TabsTrigger><TabsTrigger value="data">Demo data</TabsTrigger></TabsList>
        <TabsContent value="users">
          <div className="mb-3 flex justify-end"><FormDialog title="Add administrator" description="New users receive the shared demo password. Real deployments should use single sign-on." schema={UserForm} action={createAdminUser} trigger={<Button><Plus /> Add user</Button>} defaults={{ role: "viewer" }}
            fields={[{ name: "name", label: "Full name", required: true }, { name: "email", label: "Email", type: "email", required: true }, { name: "role", label: "Role", type: "select", options: roleOpts, required: true }, { name: "title", label: "Job title" }]} /></div>
          <DataTable rows={users} rowKey={(r) => r.id} exportName="users" searchKeys={["name", "email"]}
            columns={[{ key: "id", header: "ID", cell: (r) => <IdCell id={r.id} /> }, { key: "name", header: "Name", cell: (r) => <span className="font-medium">{r.name}{r.id === meId && <Badge tone="brand" className="ml-2">You</Badge>}</span> }, { key: "email", header: "Email" }, { key: "role", header: "Role", cell: (r) => (r.id === meId ? ROLES[r.role as Role]?.label : <NativeSelect aria-label={`Role for ${r.name}`} className="h-8 w-52" value={r.role} onChange={(e) => status.run({ id: r.id, status: r.status === "active" ? "active" : "disabled", role: e.target.value })}>{roleOpts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</NativeSelect>), value: (r) => ROLES[r.role as Role]?.label },
              { key: "lastLoginAt", header: "Last login", cell: (r) => fmt.dateTime(r.lastLoginAt) }, { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
              { key: "act", header: "", csv: false, sortable: false, align: "right", cell: (r) => r.id !== meId && <Button size="sm" variant="ghost" loading={status.pending} onClick={() => status.run({ id: r.id, status: r.status === "active" ? "disabled" : "active" })}>{r.status === "active" ? "Disable" : "Enable"}</Button> }]} />
        </TabsContent>
        <TabsContent value="roles">
          <Card><CardHeader title="Permission matrix" description="Enforced on the server for every action. The UI only hides what a role cannot do." icon={<ShieldCheck />} action={<NativeSelect aria-label="Role" className="w-56" value={role} onChange={(e) => setRole(e.target.value as Role)}>{roleOpts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</NativeSelect>} />
            <CardBody><div className="grid gap-x-8 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">{modules.map((m) => <div key={m} className="text-[12.5px]"><div className="mb-1 font-semibold capitalize text-ink-2">{m}</div><div className="flex flex-wrap gap-1">{PERMISSIONS.filter((p) => p.startsWith(`${m}:`)).map((p) => <Badge key={p} tone={perms.has(p) ? "ok" : "neutral"} className={perms.has(p) ? "" : "opacity-50 line-through"}>{p.split(":")[1]}</Badge>)}</div></div>)}</div></CardBody></Card>
        </TabsContent>
        <TabsContent value="settings"><div className="grid gap-5 xl:grid-cols-2">{SETTING_GROUPS.map((g) => <SettingCard key={g.key} group={g} value={(settings[g.key] ?? {}) as Record<string, number>} />)}
          <Card><CardHeader title="Company" /><CardBody><KV cols={1} items={Object.entries((settings.company ?? {}) as Record<string, string>).map(([k, v]) => ({ label: fmt.label(k), value: v }))} /></CardBody></Card></div></TabsContent>
        <TabsContent value="materials">
          <div className="mb-3 flex justify-end"><FormDialog title="Add material type" schema={MatForm} action={createMaterial} trigger={<Button><Plus /> Add material</Button>} fields={[{ name: "name", label: "Name", required: true }, { name: "category", label: "Category", type: "select", required: true, options: ((settings.materialCategories ?? []) as string[]).map((v) => ({ value: v, label: v })) }, { name: "description", label: "Description", type: "textarea" }]} /></div>
          <DataTable rows={materials} rowKey={(r) => r.id} columns={[{ key: "id", header: "ID", cell: (r) => <IdCell id={r.id} /> }, { key: "name", header: "Material" }, { key: "category", header: "Category" }, { key: "unit", header: "Unit" }, { key: "description", header: "Description", cell: (r) => r.description ?? "—" }, { key: "active", header: "Status", value: (r) => (r.active ? "Active" : "Inactive"), cell: (r) => <StatusBadge status={r.active ? "active" : "inactive"} /> }]} />
        </TabsContent>
        <TabsContent value="data">
          <div className="grid gap-5 lg:grid-cols-2">
            <Card><CardHeader title="Demo dataset" icon={<Database />} action={<DemoTag kind="DEMO DATA" />} /><CardBody className="space-y-3 text-[13px]"><p className="text-ink-2">All farmers, land records, calls, sensors and sales in this environment are <b>generated demonstration data</b>. No real farmer or government record is held. Integrations (land registry, telephony, IoT, banking) are not connected.</p>
              <KV cols={2} items={[{ label: "Farmers", value: counts.farmers }, { label: "Procurement orders", value: counts.orders }, { label: "Production batches", value: counts.batches }, { label: "Audit entries", value: counts.audit }]} /></CardBody></Card>
            <Card><CardHeader title="Reset demo data" icon={<RotateCcw />} /><CardBody className="space-y-3">
              <p className="text-[13px] text-ink-2">Deletes <b>every</b> record, including anything you created, and re-creates the original demo dataset. Cannot be undone.</p>
              {canReset ? <div className="flex items-end gap-2"><Field label='Type "RESET" to confirm' className="flex-1"><Input value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field><Button variant="danger" disabled={confirm !== "RESET"} loading={reset.pending} onClick={() => reset.run({ c: confirm })}><RotateCcw /> Reset</Button></div> : <p className="text-[12.5px] text-ink-3">Only a Super Administrator can reset demo data.</p>}
            </CardBody></Card>
          </div>
        </TabsContent>
      </Tabs>
    </>
  );
}
