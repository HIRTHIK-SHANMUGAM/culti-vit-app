"use client";
import Link from "next/link";
import { Ban, FileText, Truck, PackageCheck, Wallet } from "lucide-react";
import { Button, Card, CardBody, CardHeader } from "@/components/ui";
import { ActionButton, ConfirmButton, FormDialog } from "@/components/forms";
import { DataTable, IdCell, KV, Kpi, PageHeader, Stepper, StatusBadge, Timeline } from "@/components/data";
import { BuyerPaymentSchema } from "@/lib/schemas";
import { SALES_STAGES } from "@/lib/flows";
import { fmt, todayISO } from "@/lib/utils";
import { invoiceSalesOrderAction, recordBuyerPaymentAction, setSalesOrderStatusAction } from "@/server/actions/ops";
import type * as S from "@/db/schema";

type Item = typeof S.salesOrderItems.$inferSelect & { product: string; unit: string; batchId: string | null };

export function SalesDetail({ order: o, buyer, items, payments, audits, canWrite, canFinance }: { order: typeof S.salesOrders.$inferSelect; buyer: typeof S.buyers.$inferSelect; items: Item[]; payments: (typeof S.payments.$inferSelect)[]; audits: { id: string; action: string; actor: string; at: string }[]; canWrite: boolean; canFinance: boolean }) {
  const value = items.reduce((a, i) => a + i.lineTotal, 0);
  const cogs = items.reduce((a, i) => a + i.qty * i.unitCost, 0);
  const paid = payments.filter((p) => p.status === "completed").reduce((a, p) => a + p.amount, 0);
  const due = Math.max(0, value - paid);
  const cancelled = o.status === "cancelled";
  const next = o.status === "draft" ? "confirmed" : o.status === "confirmed" ? "dispatched" : o.status === "dispatched" ? "delivered" : null;
  return (
    <>
      <PageHeader eyebrow={<Link href="/sales">Buyers & Sales</Link>} title={`Order ${o.id}`} tags={<><StatusBadge status={o.status} /><StatusBadge status={o.invoiceStatus} /><StatusBadge status={o.paymentStatus} /></>} description={`${buyer.organization} · ordered ${fmt.date(o.orderDate)}${o.expectedDelivery ? ` · delivery ${fmt.date(o.expectedDelivery)}` : ""}`}
        actions={<div className="flex flex-wrap gap-2">
          {canWrite && next && <ActionButton action={setSalesOrderStatusAction} input={{ id: o.id, status: next }} variant="secondary">{next === "dispatched" ? <Truck className="size-4" /> : <PackageCheck className="size-4" />} Mark {fmt.label(next)}</ActionButton>}
          {(canWrite || canFinance) && !cancelled && o.invoiceStatus !== "invoiced" && o.status !== "draft" && <ActionButton action={invoiceSalesOrderAction} input={{ id: o.id }} variant="primary"><FileText className="size-4" /> Issue invoice</ActionButton>}
          {canFinance && o.invoiceStatus === "invoiced" && due > 0.5 && <FormDialog title="Record buyer payment" description={`Outstanding ${fmt.inr(due)}. Payment cannot exceed the outstanding balance.`} schema={BuyerPaymentSchema} action={recordBuyerPaymentAction} trigger={<Button><Wallet /> Record payment</Button>} defaults={{ salesOrderId: o.id, date: todayISO(), amount: Math.round(due * 100) / 100, method: "bank_transfer" }}
            fields={[{ name: "amount", label: "Amount (₹)", type: "number", step: "0.01", required: true }, { name: "date", label: "Received on", type: "date", required: true }, { name: "method", label: "Method", type: "select", options: ["bank_transfer", "upi", "cheque", "cash"].map((v) => ({ value: v, label: fmt.label(v) })) }, { name: "reference", label: "Reference" }]} />}
          {canWrite && !cancelled && o.paymentStatus === "unpaid" && <ConfirmButton variant="outlineDanger" danger title="Cancel sales order?" description="Reserved finished stock is released back to the product lots." action={setSalesOrderStatusAction} input={{ id: o.id, status: "cancelled" }} confirmLabel="Cancel order" icon={<Ban className="size-4" />}>Cancel</ConfirmButton>}
        </div>} />
      <div className="mb-5 rounded-xl border border-line bg-surface p-4"><Stepper stages={SALES_STAGES} current={cancelled ? "draft" : o.status} cancelled={cancelled} labels={{ draft: "Draft", confirmed: "Confirmed", dispatched: "Dispatched", delivered: "Delivered" }} /></div>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Order value" value={value} format="inr" hint="Confirmed revenue" />
        <Kpi label="Received" value={paid} format="inr" hint="Realised revenue" />
        <Kpi label="Outstanding" value={due} format="inr" tone={due > 0.5 && o.invoiceStatus === "invoiced" ? "warn" : undefined} hint={o.invoiceStatus === "invoiced" ? `Invoice ${o.invoiceRef}` : "Not invoiced yet"} />
        <Kpi label="Gross margin (on value)" value={value ? ((value - cogs) / value) * 100 : null} format="pct" hint={`COGS ${fmt.inr(cogs)}`} tone={value < cogs ? "bad" : undefined} />
      </div>
      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card><CardHeader title="Line items" description="Each line is drawn from a finished-goods lot" />
            <DataTable rows={items} rowKey={(r) => r.id} dense columns={[{ key: "product", header: "Product" }, { key: "productLotId", header: "Lot", cell: (r) => (r.batchId ? <Link className="font-mono text-[12px] hover:underline" href={`/production/${r.batchId}`}>{r.productLotId}</Link> : r.productLotId) },
              { key: "qty", header: "Qty", align: "right", cell: (r) => `${fmt.num(r.qty)} ${r.unit}` }, { key: "unitPrice", header: "Price", align: "right", cell: (r) => fmt.inr2(r.unitPrice) }, { key: "unitCost", header: "Unit cost", align: "right", cell: (r) => fmt.inr2(r.unitCost) }, { key: "lineTotal", header: "Total", align: "right", cell: (r) => fmt.inr(r.lineTotal) }]} /></Card>
          <Card><CardHeader title="Payments" />
            <DataTable rows={payments} rowKey={(r) => r.id} dense emptyTitle="No payments recorded" columns={[{ key: "id", header: "ID", cell: (r) => <IdCell id={r.id} /> }, { key: "date", header: "Date", cell: (r) => fmt.date(r.date) }, { key: "method", header: "Method", value: (r) => fmt.label(r.method) }, { key: "reference", header: "Reference" }, { key: "amount", header: "Amount", align: "right", cell: (r) => fmt.inr(r.amount) }, { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> }]} /></Card>
        </div>
        <div className="space-y-5">
          <Card><CardHeader title="Buyer" /><CardBody><KV items={[{ label: "Organisation", value: buyer.organization }, { label: "Contact", value: buyer.contactName ?? "—" }, { label: "Phone", value: buyer.phone ?? "—" }, { label: "Email", value: buyer.email ?? "—" }]} cols={1} /></CardBody></Card>
          <Card><CardHeader title="Activity" /><CardBody>{audits.length ? <Timeline items={audits.map((a) => ({ id: a.id, title: fmt.label(a.action), meta: `${a.actor} · ${fmt.dateTime(a.at)}` }))} /> : <p className="text-[12.5px] text-ink-3">No audited changes.</p>}</CardBody></Card>
        </div>
      </div>
    </>
  );
}
