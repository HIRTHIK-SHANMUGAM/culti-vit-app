"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardList, Plus, Sparkles, PackageCheck, Hourglass, Truck } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { DataTable, IdCell, Kpi, Meter, PageHeader, StatusBadge } from "@/components/data";
import { FormDialog } from "@/components/forms";
import { fmt, addDays, todayISO } from "@/lib/utils";
import { OrderSchema } from "@/lib/schemas";
import { createOrderAction } from "@/server/actions/ops";
import { ORDER_STAGES } from "@/lib/flows";

type Row = { id: string; material: string; materialTypeId: string; requiredQtyKg: number; orderDate: string; requiredDate: string; status: string; targetRate: number; priority: string; source: string; farmers: number; allocatedKg: number; collectedKg: number; createdBy: string };

export function ProcurementView({ rows, materials, rates, canWrite }: { rows: Row[]; materials: { value: string; label: string }[]; rates: { materialTypeId: string; rate: number }[]; canWrite: boolean }) {
  const router = useRouter();
  const open = rows.filter((r) => !["completed", "cancelled"].includes(r.status));
  return (
    <>
      <PageHeader title="Orders & Procurement" description="Raw material orders, farmer allocations and their progress from draft to completion."
        actions={<>
          <Link href="/agents/procurement"><Button variant="secondary"><Sparkles /> Plan with Procurement Agent</Button></Link>
          {canWrite && <FormDialog title="New procurement order" description="Orders start as drafts. Add farmer allocations, then submit for approval before sending." schema={OrderSchema} action={createOrderAction} trigger={<Button><Plus /> New order</Button>}
            onDone={(d) => { router.push(`/procurement/${(d as { id: string }).id}`); }}
            defaults={{ priority: "normal", requiredDate: addDays(todayISO(), 10) }}
            fields={[
              { name: "materialTypeId", label: "Material", type: "select", options: materials, required: true, hint: rates.length ? `Official rates: ${rates.map((r) => `${materials.find((m) => m.value === r.materialTypeId)?.label}: ₹${r.rate}`).join(" · ")}` : undefined, span: 2 },
              { name: "requiredQtyKg", label: "Required quantity (kg)", type: "number", required: true }, { name: "targetRate", label: "Target rate (₹/kg)", type: "number", required: true, step: "0.01" },
              { name: "requiredDate", label: "Required by", type: "date", required: true }, { name: "priority", label: "Priority", type: "select", options: ["low", "normal", "high", "urgent"].map((v) => ({ value: v, label: fmt.label(v) })) },
              { name: "notes", label: "Notes", type: "textarea" },
            ]} />}
        </>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Open orders" value={open.length} icon={<ClipboardList />} hint={fmt.t(open.reduce((a, r) => a + r.requiredQtyKg, 0)) + " required"} />
        <Kpi label="Awaiting approval" value={rows.filter((r) => r.status === "awaiting_approval").length} icon={<Hourglass />} tone="warn" />
        <Kpi label="In collection" value={rows.filter((r) => ["accepted", "scheduled", "collected"].includes(r.status)).length} icon={<Truck />} tone="info" />
        <Kpi label="Completed" value={rows.filter((r) => r.status === "completed").length} icon={<PackageCheck />} hint={fmt.t(rows.filter((r) => r.status === "completed").reduce((a, r) => a + r.collectedKg, 0)) + " collected"} />
      </div>
      <DataTable rows={rows} rowKey={(r) => r.id} rowHref={(r) => `/procurement/${r.id}`} exportName="procurement-orders" initialSort={{ key: "orderDate", dir: "desc" }} searchKeys={["id", "material", "status", "createdBy"]}
        filters={[
          { key: "st", label: "Status", options: [...ORDER_STAGES, "cancelled"].map((v) => ({ value: v, label: fmt.label(v) })), get: (r) => r.status },
          { key: "m", label: "Material", options: materials, get: (r) => r.materialTypeId },
          { key: "p", label: "Priority", options: ["low", "normal", "high", "urgent"].map((v) => ({ value: v, label: fmt.label(v) })), get: (r) => r.priority },
        ]}
        columns={[
          { key: "id", header: "Order", cell: (r) => <div className="flex items-center gap-1.5"><IdCell id={r.id} href={`/procurement/${r.id}`} />{r.source === "agent" && <Badge tone="brand">AI</Badge>}</div> },
          { key: "material", header: "Material" },
          { key: "requiredQtyKg", header: "Required", align: "right", cell: (r) => fmt.t(r.requiredQtyKg, 2) },
          { key: "progress", header: "Collected", value: (r) => r.collectedKg / r.requiredQtyKg, cell: (r) => <Meter value={r.collectedKg} max={r.requiredQtyKg} format={(n) => fmt.t(n)} /> },
          { key: "farmers", header: "Farmers", align: "right" },
          { key: "targetRate", header: "Rate", align: "right", cell: (r) => `₹${r.targetRate.toFixed(2)}` },
          { key: "orderDate", header: "Ordered", cell: (r) => fmt.date(r.orderDate), hideOnMobile: true },
          { key: "requiredDate", header: "Required by", cell: (r) => <span className={r.requiredDate < todayISO() && !["completed", "cancelled"].includes(r.status) ? "font-medium text-bad" : ""}>{fmt.date(r.requiredDate)}</span> },
          { key: "priority", header: "Priority", cell: (r) => <StatusBadge status={r.priority} /> },
          { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
        ]} />
    </>
  );
}
