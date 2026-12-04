"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Send, XCircle, CheckCircle2, History, Users, Truck, Route, ShieldCheck, Clock } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, DemoTag, Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui";
import { DataTable, IdCell, KV, Kpi, Meter, PageHeader, StatusBadge, Stepper, Timeline } from "@/components/data";
import { ConfirmButton, FormDialog, useAction } from "@/components/forms";
import { ORDER_STAGES } from "@/lib/flows";
import { AllocationSchema } from "@/lib/schemas";
import { fmt, todayISO } from "@/lib/utils";
import type * as S from "@/db/schema";
import { addAllocationAction, cancelOrderAction, setOrderStatusAction, submitOrderForApprovalAction, updateAllocationAction } from "@/server/actions/ops";

type Order = typeof S.procurementOrders.$inferSelect;
type Alloc = typeof S.orderAllocations.$inferSelect & { farmerName: string; village: string };
type Asn = typeof S.collectionAssignments.$inferSelect & { farmerName: string; operator: string; vehicle: string };
type Col = typeof S.collectionRecords.$inferSelect & { farmerName: string };

export function OrderDetail({ order: o, material, allocations, assignments, collections, events, approvals, candidates, perms }: {
  order: Order; material: string; allocations: Alloc[]; assignments: Asn[]; collections: Col[]; events: (typeof S.orderEvents.$inferSelect)[]; approvals: (typeof S.approvals.$inferSelect)[];
  candidates: { value: string; farmId: string | null; label: string; rate: number | null }[]; perms: { write: boolean; dispatch: boolean };
}) {
  const router = useRouter();
  const live = allocations.filter((a) => !["cancelled", "declined"].includes(a.status));
  const allocated = live.reduce((a, x) => a + x.allocatedQtyKg, 0);
  const accepted = live.reduce((a, x) => a + x.acceptedQtyKg, 0);
  const collected = collections.reduce((a, c) => a + c.acceptedKg, 0);
  const closed = ["completed", "cancelled"].includes(o.status);
  const upd = useAction(updateAllocationAction);
  const pendingApproval = approvals.find((a) => a.status === "pending");

  return (
    <>
      <PageHeader eyebrow={<Link href="/procurement">Orders & Procurement</Link>} title={`${o.id} · ${material}`}
        tags={<><StatusBadge status={o.status} /><StatusBadge status={o.priority} />{o.source === "agent" && <DemoTag kind="SIMULATED AI" title="Proposed by the Procurement Agent" />}</>}
        description={`${fmt.t(o.requiredQtyKg, 2)} required by ${fmt.date(o.requiredDate)} at ₹${o.targetRate.toFixed(2)}/kg · created ${fmt.date(o.orderDate)} by ${o.createdBy}`}
        actions={perms.write && !closed && <>
          {["draft", "proposed"].includes(o.status) && <ConfirmButton size="md" title="Submit order for approval?" description="An approver must approve before allocation requests are sent to farmers." action={submitOrderForApprovalAction} input={{ id: o.id }} disabled={!live.length} icon={<ShieldCheck className="size-4" />}>Submit for approval</ConfirmButton>}
          {o.status === "collected" && <ConfirmButton size="md" title="Mark quality checked?" action={setOrderStatusAction} input={{ id: o.id, status: "quality_checked" }} icon={<CheckCircle2 className="size-4" />}>Quality checked</ConfirmButton>}
          {o.status === "quality_checked" && <ConfirmButton size="md" title="Complete this order?" action={setOrderStatusAction} input={{ id: o.id, status: "completed" }} icon={<CheckCircle2 className="size-4" />}>Complete order</ConfirmButton>}
          <ConfirmButton size="md" variant="outlineDanger" danger title={`Cancel ${o.id}?`} description="Open allocations are cancelled. Collected material stays in inventory." action={cancelOrderAction} input={{ id: o.id }} requireReason icon={<XCircle className="size-4" />}>Cancel</ConfirmButton>
        </>} />

      <Card className="mb-5"><CardBody className="py-4"><Stepper stages={ORDER_STAGES} current={o.status} cancelled={o.status === "cancelled"} /></CardBody></Card>
      {pendingApproval && (
        <div className="mb-5 flex items-center gap-3 rounded-xl border border-warn/30 bg-warn-bg px-4 py-3 text-[12.5px] text-warn">
          <Clock className="size-4" /> Waiting for approval <Link href={`/approvals?id=${pendingApproval.id}`} className="font-mono font-medium underline">{pendingApproval.id}</Link> — {pendingApproval.title}
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Allocated" value={allocated} format="kg" icon={<Users />} hint={`${live.length} farmer(s) · ${fmt.pct((allocated / o.requiredQtyKg) * 100, 0)} of requirement`} />
        <Kpi label="Accepted by farmers" value={accepted} format="kg" icon={<CheckCircle2 />} />
        <Kpi label="Collected (accepted)" value={collected} format="kg" icon={<Truck />} hint={`${collections.length} collection(s)`} />
        <Kpi label="Est. procurement cost" value={live.reduce((a, x) => a + x.allocatedQtyKg * x.agreedRate, 0)} format="inr" icon={<Route />} hint="Allocated qty × agreed rate" />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader title="Farmer allocations" description="Allocations may exceed the requirement by at most 10%." icon={<Users />}
              action={perms.write && !closed && (
                <FormDialog title="Add farmer allocation" schema={AllocationSchema} action={addAllocationAction} trigger={<Button size="sm"><Plus /> Add farmer</Button>}
                  defaults={{ orderId: o.id, agreedRate: o.targetRate, estCollectionDate: o.requiredDate }}
                  transform={(v) => ({ ...v, farmId: candidates.find((c) => c.value === v.farmerId)?.farmId ?? null })}
                  fields={[
                    { name: "farmerId", label: "Farmer (ranked: matching crop / contract, distance)", type: "select", options: candidates, required: true, span: 2 },
                    { name: "allocatedQtyKg", label: "Quantity (kg)", type: "number", required: true, hint: `Remaining: ${fmt.kg(Math.max(0, o.requiredQtyKg - allocated))}` },
                    { name: "agreedRate", label: "Agreed rate (₹/kg)", type: "number", step: "0.01", required: true, hint: "Use the contract rate where one exists" },
                    { name: "estCollectionDate", label: "Estimated collection", type: "date" },
                  ]} />
              )} />
            <DataTable rows={allocations} rowKey={(r) => r.id} compact pageSize={20} emptyTitle="No farmers allocated yet" columns={[
              { key: "farmerName", header: "Farmer", cell: (r) => <div className="min-w-28"><Link href={`/farmers/${r.farmerId}`} className="font-medium text-ink hover:underline">{r.farmerName}</Link><div className="text-[11px] text-ink-3">{r.village}</div></div> },
              { key: "allocatedQtyKg", header: "Allocated", align: "right", cell: (r) => fmt.kg(r.allocatedQtyKg) },
              { key: "acceptedQtyKg", header: "Accepted", align: "right", cell: (r) => fmt.kg(r.acceptedQtyKg) },
              { key: "deliveredQtyKg", header: "Delivered", align: "right", cell: (r) => <Meter value={r.deliveredQtyKg} max={r.acceptedQtyKg || r.allocatedQtyKg} /> },
              { key: "agreedRate", header: "Rate", align: "right", cell: (r) => `₹${r.agreedRate.toFixed(2)}` },
              { key: "estCollectionDate", header: "Est. date", cell: (r) => fmt.dateShort(r.estCollectionDate) },
              { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
              { key: "act", header: "", sortable: false, csv: false, cell: (r) => (perms.write || perms.dispatch) && !["collected", "cancelled", "declined"].includes(r.status) ? (
                <Menu>
                  <MenuTrigger asChild><Button size="sm" variant="ghost" loading={upd.pending}>Actions</Button></MenuTrigger>
                  <MenuContent>
                    {r.status === "sent" && <MenuItem onSelect={() => upd.run({ id: r.id, action: "accept", acceptedQtyKg: r.allocatedQtyKg })}>Record farmer acceptance</MenuItem>}
                    {r.status === "sent" && <MenuItem onSelect={() => upd.run({ id: r.id, action: "decline", note: "Farmer declined (recorded by admin)" })}>Record decline</MenuItem>}
                    {["accepted", "scheduled"].includes(r.status) && <MenuItem onSelect={() => { router.push(`/dispatch?assign=${r.id}`); }}>Assign collection…</MenuItem>}
                    <MenuItem danger onSelect={() => upd.run({ id: r.id, action: "cancel", note: "Cancelled by administrator" })}>Cancel allocation</MenuItem>
                  </MenuContent>
                </Menu>
              ) : null },
            ]} />
          </Card>
          <Card>
            <CardHeader title="Collection assignments" icon={<Truck />} action={perms.dispatch && <Link href="/dispatch"><Button size="sm" variant="secondary">Open dispatch</Button></Link>} />
            <DataTable rows={assignments} rowKey={(r) => r.id} compact emptyTitle="No collections scheduled" columns={[
              { key: "id", header: "Assignment", cell: (r) => <IdCell id={r.id} /> }, { key: "farmerName", header: "Farmer" }, { key: "operator", header: "Operator" }, { key: "vehicle", header: "Vehicle" },
              { key: "scheduledDate", header: "When", cell: (r) => `${fmt.dateShort(r.scheduledDate)} ${r.scheduledTime}` }, { key: "expectedQtyKg", header: "Expected", align: "right", cell: (r) => fmt.kg(r.expectedQtyKg) },
              { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
            ]} />
          </Card>
          <Card>
            <CardHeader title="Collections received" icon={<CheckCircle2 />} />
            <DataTable rows={collections} rowKey={(r) => r.id} rowHref={(r) => `/collections/${r.id}`} compact emptyTitle="Nothing collected yet" columns={[
              { key: "id", header: "Collection", cell: (r) => <IdCell id={r.id} href={`/collections/${r.id}`} /> }, { key: "farmerName", header: "Farmer" }, { key: "completedAt", header: "Date", cell: (r) => fmt.date(r.completedAt) },
              { key: "netKg", header: "Net", align: "right", cell: (r) => fmt.kg(r.netKg) }, { key: "acceptedKg", header: "Accepted", align: "right", cell: (r) => fmt.kg(r.acceptedKg) },
              { key: "qualityStatus", header: "Quality", cell: (r) => <StatusBadge status={r.qualityStatus} /> },
            ]} />
          </Card>
        </div>
        <aside className="space-y-5">
          <Card>
            <CardHeader title="Order details" />
            <CardBody><KV cols={1} items={[{ label: "Material", value: material }, { label: "Required", value: fmt.kg(o.requiredQtyKg) }, { label: "Target rate", value: `₹${o.targetRate.toFixed(2)}/kg` }, { label: "Required by", value: <span className={o.requiredDate < todayISO() && !closed ? "text-bad" : ""}>{fmt.date(o.requiredDate)}</span> }, { label: "Source", value: o.source === "agent" ? <Badge tone="brand">Procurement Agent (simulated)</Badge> : "Manual" }, { label: "Notes", value: o.notes ?? "—" }]} /></CardBody>
          </Card>
          <Card>
            <CardHeader title="Status timeline" icon={<History />} />
            <CardBody><Timeline items={events.map((e) => ({ id: e.id, title: <StatusBadge status={e.status} />, meta: `${fmt.dateTime(e.at)} · ${e.actor}`, body: e.note ? <span className="text-[12px] text-ink-2">{e.note}</span> : undefined, tone: e.status === "cancelled" ? "bad" : e.status === "completed" ? "ok" : "info" }))} /></CardBody>
          </Card>
          {approvals.length > 0 && (
            <Card>
              <CardHeader title="Approvals" icon={<Send />} />
              <CardBody className="space-y-2">{approvals.map((a) => <Link key={a.id} href={`/approvals?id=${a.id}`} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-[12px] hover:bg-surface-2"><span className="font-mono">{a.id}</span><StatusBadge status={a.status} /></Link>)}</CardBody>
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}
