"use client";
import * as React from "react";
import { Plus, Trash2, Handshake, Receipt, Coins, Wallet } from "lucide-react";
import { Button, Dialog, Field, Input, NativeSelect, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { DataTable, IdCell, Kpi, PageHeader, StatusBadge } from "@/components/data";
import { FormDialog, useAction } from "@/components/forms";
import { useTabParam } from "@/components/data/range-filter";
import { BuyerSchema } from "@/lib/schemas";
import { fmt } from "@/lib/utils";
import { createBuyerAction, createSalesOrderAction } from "@/server/actions/ops";
import type * as S from "@/db/schema";

type Order = typeof S.salesOrders.$inferSelect & { buyer: string; value: number; paid: number; due: number; lines: number };
type BuyerRow = typeof S.buyers.$inferSelect & { orders: number; value: number; due: number };
type Lot = { id: string; label: string; available: number; price: number; cost: number; unit: string };
type Line = { lotId: string; qty: string; price: string };

function NewOrder({ buyers, lots }: { buyers: BuyerRow[]; lots: Lot[] }) {
  const [open, setOpen] = React.useState(false);
  const [buyerId, setBuyerId] = React.useState("");
  const [lines, setLines] = React.useState<Line[]>([{ lotId: "", qty: "", price: "" }]);
  const [delivery, setDelivery] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const { run, pending } = useAction(createSalesOrderAction, { onSuccess: () => { setOpen(false); setLines([{ lotId: "", qty: "", price: "" }]); setBuyerId(""); } });
  const set = (i: number, p: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const total = lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.price) || 0), 0);
  const submit = () => {
    const bad = lines.find((l) => { const lot = lots.find((x) => x.id === l.lotId); return !lot || !(Number(l.qty) > 0) || !(Number(l.price) > 0) || Number(l.qty) > lot.available; });
    if (!buyerId) return setErr("Select a buyer");
    if (bad) return setErr("Each line needs a lot, a quantity within available stock, and a price");
    setErr(null);
    run({ buyerId, expectedDelivery: delivery || null, status: "confirmed", items: lines.map((l) => ({ productLotId: l.lotId, qty: Number(l.qty), unitPrice: Number(l.price) })) });
  };
  return (
    <>
      <Button onClick={() => setOpen(true)}><Plus /> New sales order</Button>
      <Dialog open={open} onOpenChange={setOpen} title="New sales order" description="Finished stock is reserved from the chosen lots immediately. Backorders are not allowed." size="lg"
        footer={<><span className="mr-auto text-[13px] text-ink-2">Order value <b className="num">{fmt.inr(total)}</b></span><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button loading={pending} onClick={submit}>Create order</Button></>}>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Buyer" required><NativeSelect value={buyerId} onChange={(e) => setBuyerId(e.target.value)}><option value="">Select…</option>{buyers.filter((b) => b.status === "active").map((b) => <option key={b.id} value={b.id}>{b.organization}</option>)}</NativeSelect></Field>
            <Field label="Expected delivery"><Input type="date" value={delivery} onChange={(e) => setDelivery(e.target.value)} /></Field>
          </div>
          {lines.map((l, i) => { const lot = lots.find((x) => x.id === l.lotId); return (
            <div key={i} className="grid items-end gap-3 rounded-lg border border-line p-3 sm:grid-cols-[1fr_110px_110px_auto]">
              <Field label={i === 0 ? "Product lot" : "Lot"}><NativeSelect value={l.lotId} onChange={(e) => { const x = lots.find((q) => q.id === e.target.value); set(i, { lotId: e.target.value, price: x ? String(x.price) : "" }); }}><option value="">Select lot…</option>{lots.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</NativeSelect></Field>
              <Field label={`Qty${lot ? ` (${lot.unit})` : ""}`}><Input type="number" min="0" step="any" value={l.qty} onChange={(e) => set(i, { qty: e.target.value })} /></Field>
              <Field label="Price / unit"><Input type="number" min="0" step="0.01" value={l.price} onChange={(e) => set(i, { price: e.target.value })} /></Field>
              <Button variant="ghost" size="sm" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 /></Button>
              {lot && Number(l.price) > 0 && <p className="col-span-full text-[11.5px] text-ink-3">Unit cost {fmt.inr2(lot.cost)} → margin {(((Number(l.price) - lot.cost) / Number(l.price)) * 100).toFixed(1)}%{Number(l.price) < lot.cost && <b className="ml-1 text-bad">below cost</b>}</p>}
            </div>
          ); })}
          <Button variant="secondary" size="sm" onClick={() => setLines((ls) => [...ls, { lotId: "", qty: "", price: "" }])}><Plus /> Add line</Button>
          {err && <p role="alert" className="text-[12.5px] text-bad">{err}</p>}
        </div>
      </Dialog>
    </>
  );
}

export function SalesView({ orders, buyers, lots, canWrite }: { orders: Order[]; buyers: BuyerRow[]; lots: Lot[]; canWrite: boolean }) {
  const [tab, setTab] = useTabParam("orders");
  const live = orders.filter((o) => o.status !== "cancelled");
  const confirmed = live.reduce((a, o) => a + o.value, 0);
  const invoiced = live.filter((o) => o.invoiceStatus === "invoiced").reduce((a, o) => a + o.value, 0);
  const received = live.reduce((a, o) => a + o.paid, 0);
  return (
    <>
      <PageHeader title="Buyers & Sales" description="Sales orders against finished-goods lots, invoicing and buyer payments."
        actions={canWrite && <div className="flex gap-2"><FormDialog title="Add buyer" schema={BuyerSchema} action={createBuyerAction} trigger={<Button variant="secondary"><Plus /> Buyer</Button>} fields={[{ name: "organization", label: "Organisation", required: true }, { name: "name", label: "Display name", required: true }, { name: "contactName", label: "Contact person" }, { name: "phone", label: "Phone", type: "tel" }, { name: "email", label: "Email", type: "email" }, { name: "address", label: "Address", type: "textarea" }]} /><NewOrder buyers={buyers} lots={lots} /></div>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Confirmed" value={confirmed} format="inrCompact" icon={<Handshake />} hint={`${live.length} orders`} />
        <Kpi label="Invoiced" value={invoiced} format="inrCompact" icon={<Receipt />} />
        <Kpi label="Received" value={received} format="inrCompact" icon={<Coins />} hint="Realised revenue" />
        <Kpi label="Outstanding" value={invoiced - received} format="inrCompact" icon={<Wallet />} tone={invoiced - received > 0 ? "warn" : undefined} hint="Invoiced, unpaid" />
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList><TabsTrigger value="orders" count={orders.length}>Sales orders</TabsTrigger><TabsTrigger value="buyers" count={buyers.length}>Buyers</TabsTrigger></TabsList>
        <TabsContent value="orders">
          <DataTable rows={orders} rowKey={(r) => r.id} exportName="sales-orders" rowHref={(r) => `/sales/${r.id}`} searchKeys={["id", "buyer", "invoiceRef"]} initialSort={{ key: "orderDate", dir: "desc" }}
            filters={[{ key: "status", label: "Status", get: (r) => r.status, options: ["draft", "confirmed", "dispatched", "delivered", "cancelled"].map((v) => ({ value: v, label: fmt.label(v) })) }, { key: "pay", label: "Payment", get: (r) => r.paymentStatus, options: ["unpaid", "partial", "paid"].map((v) => ({ value: v, label: fmt.label(v) })) }]}
            columns={[{ key: "id", header: "Order", cell: (r) => <IdCell id={r.id} /> }, { key: "buyer", header: "Buyer" }, { key: "orderDate", header: "Date", cell: (r) => fmt.date(r.orderDate) }, { key: "lines", header: "Lines", align: "right" }, { key: "value", header: "Value", align: "right", cell: (r) => fmt.inr(r.value) }, { key: "paid", header: "Received", align: "right", cell: (r) => fmt.inr(r.paid) },
              { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> }, { key: "invoiceStatus", header: "Invoice", cell: (r) => <StatusBadge status={r.invoiceStatus} /> }, { key: "paymentStatus", header: "Payment", cell: (r) => <StatusBadge status={r.paymentStatus} /> }]} />
        </TabsContent>
        <TabsContent value="buyers">
          <DataTable rows={buyers} rowKey={(r) => r.id} exportName="buyers" searchKeys={["organization", "name", "contactName"]}
            columns={[{ key: "id", header: "ID", cell: (r) => <IdCell id={r.id} /> }, { key: "organization", header: "Organisation", cell: (r) => <span className="font-medium">{r.organization}</span> }, { key: "contactName", header: "Contact", cell: (r) => r.contactName ?? "—" }, { key: "phone", header: "Phone", cell: (r) => r.phone ?? "—" }, { key: "orders", header: "Orders", align: "right" }, { key: "value", header: "Order value", align: "right", cell: (r) => fmt.inr(r.value) }, { key: "due", header: "Outstanding", align: "right", cell: (r) => (r.due > 0.5 ? <span className="text-warn">{fmt.inr(r.due)}</span> : "—") }, { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> }]} />
        </TabsContent>
      </Tabs>
    </>
  );
}
