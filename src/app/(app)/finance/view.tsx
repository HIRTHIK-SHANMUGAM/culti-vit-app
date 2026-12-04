"use client";
import * as React from "react";
import Link from "next/link";
import { AlertTriangle, Banknote, Landmark, Plus, Receipt, Wallet } from "lucide-react";
import { Badge, Button, Dialog, Field, NativeSelect, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from "@/components/ui";
import { DataTable, IdCell, Kpi, PageHeader, StatusBadge } from "@/components/data";
import { ConfirmButton, FormDialog, useAction } from "@/components/forms";
import { useTabParam } from "@/components/data/range-filter";
import { AdjustmentSchema, ExpenseSchema, FarmerPaymentSchema } from "@/lib/schemas";
import { fmt, todayISO } from "@/lib/utils";
import { decideAdjustmentAction, reconcilePaymentAction, recordExpenseAction, recordFarmerPaymentAction, requestAdjustmentAction } from "@/server/actions/ops";
import type * as S from "@/db/schema";

type Payable = { id: string; fullName: string; village: string; supplyCredits: number; adjustments: number; totalPayable: number; paid: number; pending: number; pendingAdjustments: number; oldestUnpaid: string | null };
type Recv = { id: string; buyer: string; invoiceRef: string; orderDate: string; value: number; paid: number; due: number; age: number };
type Pay = typeof S.payments.$inferSelect & { party: string };
type Adj = typeof S.farmerLedger.$inferSelect & { farmer: string };
type Opt = { value: string; label: string }[];

export function FinanceView({ sales, payables, receivables, payments, expenses, pendingAdj, farmers, openOrders, canWrite }: {
  sales: { confirmed: number; invoiced: number; realized: number; outstanding: number; grossProfit: number; grossMarginPct: number | null }; payables: Payable[]; receivables: Recv[]; payments: Pay[]; expenses: (typeof S.expenses.$inferSelect)[]; pendingAdj: Adj[]; farmers: Opt; openOrders: Opt; canWrite: boolean;
}) {
  const [tab, setTab] = useTabParam("payables");
  const [payFor, setPayFor] = React.useState<Payable | null>(null);
  const [recon, setRecon] = React.useState<Pay | null>(null);
  const [note, setNote] = React.useState("");
  const [orderId, setOrderId] = React.useState("");
  const rec = useAction(reconcilePaymentAction, { onSuccess: () => setRecon(null) });
  const totalPayable = payables.reduce((a, p) => a + Math.max(0, p.pending), 0);
  const unrec = payments.filter((p) => !p.reconciled);
  return (
    <>
      <PageHeader title="Finance & Revenue" description="Farmer payables, buyer receivables, expenses and payment reconciliation. Revenue stages are kept separate."
        actions={canWrite && <div className="flex gap-2">
          <FormDialog title="Request ledger adjustment" description="Adjustments change what a farmer is owed and need approval before they count." schema={AdjustmentSchema} action={requestAdjustmentAction} trigger={<Button variant="secondary">Adjustment</Button>} defaults={{ direction: "debit" }}
            fields={[{ name: "farmerId", label: "Farmer", type: "select", options: farmers, required: true }, { name: "direction", label: "Direction", type: "select", options: [{ value: "debit", label: "Debit (reduces payable)" }, { value: "credit", label: "Credit (increases payable)" }] }, { name: "amount", label: "Amount (₹)", type: "number", step: "0.01", required: true }, { name: "reason", label: "Reason", type: "textarea", required: true }]} />
          <FormDialog title="Record expense" schema={ExpenseSchema} action={recordExpenseAction} trigger={<Button><Plus /> Expense</Button>} defaults={{ date: todayISO(), category: "other", isEstimate: false }}
            fields={[{ name: "category", label: "Category", type: "select", required: true, options: ["transport", "electricity", "labour", "maintenance", "consumables", "other"].map((v) => ({ value: v, label: fmt.label(v) })) }, { name: "amount", label: "Amount (₹)", type: "number", step: "0.01", required: true }, { name: "date", label: "Date", type: "date", required: true }, { name: "description", label: "Description", required: true, span: 2 }, { name: "relatedId", label: "Related ID (batch / order)" }, { name: "isEstimate", label: "This is an estimate", type: "switch" }]} />
        </div>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Kpi label="Confirmed" value={sales.confirmed} format="inrCompact" icon={<Receipt />} className="lg:col-span-1" />
        <Kpi label="Invoiced" value={sales.invoiced} format="inrCompact" icon={<Receipt />} />
        <Kpi label="Realised" value={sales.realized} format="inrCompact" icon={<Landmark />} hint="Cash received" />
        <Kpi label="Receivable" value={sales.outstanding} format="inrCompact" icon={<Wallet />} tone={sales.outstanding > 0 ? "warn" : undefined} />
        <Kpi label="Farmer payable" value={totalPayable} format="inrCompact" icon={<Banknote />} tone={totalPayable > 0 ? "warn" : undefined} hint="Approved, unpaid" />
        <Kpi label="Gross margin" value={sales.grossMarginPct} format="pct" hint={`Profit ${fmt.inrCompact(sales.grossProfit)}`} />
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList><TabsTrigger value="payables" count={payables.length}>Farmer payables</TabsTrigger><TabsTrigger value="receivables" count={receivables.length}>Buyer receivables</TabsTrigger><TabsTrigger value="expenses" count={expenses.length}>Expenses</TabsTrigger><TabsTrigger value="payments" count={payments.length}>Payments & reconciliation</TabsTrigger>{pendingAdj.length > 0 && <TabsTrigger value="adjustments" count={pendingAdj.length}>Adjustments</TabsTrigger>}</TabsList>
        <TabsContent value="payables">
          <DataTable rows={payables} rowKey={(r) => r.id} exportName="farmer-payables" searchKeys={["fullName", "village"]} initialSort={{ key: "pending", dir: "desc" }}
            filters={[{ key: "due", label: "Balance", get: (r) => (r.pending > 0.5 ? "due" : "settled"), options: [{ value: "due", label: "Payable" }, { value: "settled", label: "Settled" }] }]}
            columns={[{ key: "fullName", header: "Farmer", cell: (r) => <Link className="font-medium hover:underline" href={`/farmers/${r.id}?tab=ledger`} onClick={(e) => e.stopPropagation()}>{r.fullName}</Link> }, { key: "village", header: "Village" }, { key: "supplyCredits", header: "Supply value", align: "right", cell: (r) => fmt.inr(r.supplyCredits) }, { key: "adjustments", header: "Adjustments", align: "right", cell: (r) => (r.adjustments ? fmt.inr(r.adjustments) : "—") },
              { key: "paid", header: "Paid", align: "right", cell: (r) => fmt.inr(r.paid) }, { key: "pending", header: "Payable now", align: "right", cell: (r) => <b className={r.pending > 0.5 ? "text-warn" : ""}>{fmt.inr(r.pending)}</b> }, { key: "pendingAdjustments", header: "Pending adj.", align: "right", cell: (r) => (r.pendingAdjustments ? <Badge tone="info">{fmt.inr(r.pendingAdjustments)}</Badge> : "—") },
              { key: "oldestUnpaid", header: "Oldest unpaid", cell: (r) => fmt.date(r.oldestUnpaid) }, { key: "act", header: "", csv: false, sortable: false, align: "right", cell: (r) => canWrite && r.pending > 0.5 ? <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); setPayFor(r); }}>Pay</Button> : null }]} />
        </TabsContent>
        <TabsContent value="receivables">
          <DataTable rows={receivables} rowKey={(r) => r.id} exportName="receivables" rowHref={(r) => `/sales/${r.id}`} emptyTitle="No outstanding receivables" initialSort={{ key: "age", dir: "desc" }}
            columns={[{ key: "id", header: "Order", cell: (r) => <IdCell id={r.id} /> }, { key: "buyer", header: "Buyer" }, { key: "invoiceRef", header: "Invoice" }, { key: "orderDate", header: "Order date", cell: (r) => fmt.date(r.orderDate) }, { key: "age", header: "Age", align: "right", cell: (r) => <span className={r.age > 30 ? "text-bad" : ""}>{r.age} d</span> }, { key: "value", header: "Invoiced", align: "right", cell: (r) => fmt.inr(r.value) }, { key: "paid", header: "Received", align: "right", cell: (r) => fmt.inr(r.paid) }, { key: "due", header: "Outstanding", align: "right", cell: (r) => <b>{fmt.inr(r.due)}</b> }]} />
        </TabsContent>
        <TabsContent value="expenses">
          <DataTable rows={expenses} rowKey={(r) => r.id} exportName="expenses" searchKeys={["description", "category", "relatedId"]} initialSort={{ key: "date", dir: "desc" }}
            filters={[{ key: "category", label: "Category", get: (r) => r.category, options: [...new Set(expenses.map((e) => e.category))].map((v) => ({ value: v, label: fmt.label(v) })) }]}
            columns={[{ key: "id", header: "ID", cell: (r) => <IdCell id={r.id} /> }, { key: "date", header: "Date", cell: (r) => fmt.date(r.date) }, { key: "category", header: "Category", value: (r) => fmt.label(r.category) }, { key: "description", header: "Description" }, { key: "relatedId", header: "Related", cell: (r) => r.relatedId ?? "—" }, { key: "isEstimate", header: "Type", value: (r) => (r.isEstimate ? "Estimate" : "Actual"), cell: (r) => (r.isEstimate ? <Badge tone="warn">Estimate</Badge> : "Actual") }, { key: "amount", header: "Amount", align: "right", cell: (r) => fmt.inr(r.amount) }]} />
        </TabsContent>
        <TabsContent value="payments">
          {unrec.length > 0 && <div className="mb-3 flex items-center gap-2 rounded-lg border border-warn/30 bg-warn-bg px-3 py-2 text-[12.5px] text-warn"><AlertTriangle className="size-4" /> {unrec.length} payment(s) are not reconciled against an invoice.</div>}
          <DataTable rows={payments} rowKey={(r) => r.id} exportName="payments" searchKeys={["party", "reference", "id"]} initialSort={{ key: "date", dir: "desc" }}
            filters={[{ key: "type", label: "Party", get: (r) => r.partyType, options: [{ value: "farmer", label: "Farmer" }, { value: "buyer", label: "Buyer" }] }, { key: "rec", label: "Reconciled", get: (r) => (r.reconciled ? "yes" : "no"), options: [{ value: "yes", label: "Reconciled" }, { value: "no", label: "Unreconciled" }] }]}
            columns={[{ key: "id", header: "ID", cell: (r) => <IdCell id={r.id} /> }, { key: "date", header: "Date", cell: (r) => fmt.date(r.date) }, { key: "partyType", header: "Party", value: (r) => fmt.label(r.partyType) }, { key: "party", header: "Name" }, { key: "salesOrderId", header: "Order", cell: (r) => (r.salesOrderId ? <Link className="font-mono text-[12px] hover:underline" href={`/sales/${r.salesOrderId}`}>{r.salesOrderId}</Link> : "—") }, { key: "reference", header: "Reference" }, { key: "amount", header: "Amount", align: "right", cell: (r) => fmt.inr(r.amount) },
              { key: "reconciled", header: "Reconciled", value: (r) => (r.reconciled ? "Yes" : "No"), cell: (r) => (r.reconciled ? <Badge tone="ok" dot>Yes</Badge> : canWrite && r.partyType === "buyer" ? <Button size="sm" variant="secondary" onClick={() => { setRecon(r); setNote(""); setOrderId(r.salesOrderId ?? ""); }}>Reconcile</Button> : <Badge tone="warn" dot>No</Badge>) }]} />
        </TabsContent>
        <TabsContent value="adjustments">
          <DataTable rows={pendingAdj} rowKey={(r) => r.id} dense columns={[{ key: "farmer", header: "Farmer" }, { key: "direction", header: "Direction", value: (r) => fmt.label(r.direction) }, { key: "amount", header: "Amount", align: "right", cell: (r) => fmt.inr(r.amount) }, { key: "note", header: "Reason", cell: (r) => r.note ?? "—" }, { key: "date", header: "Requested", cell: (r) => fmt.date(r.date) }, { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
            { key: "act", header: "", csv: false, align: "right", cell: (r) => canWrite && <span className="flex justify-end gap-1.5"><ConfirmButton title="Approve adjustment?" action={decideAdjustmentAction} input={{ id: r.id, approve: true }} confirmLabel="Approve">Approve</ConfirmButton><ConfirmButton variant="outlineDanger" danger title="Reject adjustment?" action={decideAdjustmentAction} input={{ id: r.id, approve: false }} confirmLabel="Reject">Reject</ConfirmButton></span> }]} />
        </TabsContent>
      </Tabs>
      {payFor && <FormDialog open onOpenChange={(o) => !o && setPayFor(null)} onDone={() => setPayFor(null)} title={`Pay ${payFor.fullName}`} description={`Payable now ${fmt.inr(payFor.pending)}. Overpayment is rejected.`} schema={FarmerPaymentSchema} action={recordFarmerPaymentAction} defaults={{ farmerId: payFor.id, amount: payFor.pending, date: todayISO(), method: "bank_transfer" }}
        confirmNote="This records a payment in the ledger. No money moves — FibreFlow has no bank integration."
        fields={[{ name: "amount", label: "Amount (₹)", type: "number", step: "0.01", required: true }, { name: "date", label: "Date", type: "date", required: true }, { name: "method", label: "Method", type: "select", options: ["bank_transfer", "upi", "cheque", "cash"].map((v) => ({ value: v, label: fmt.label(v) })) }, { name: "reference", label: "Reference" }, { name: "note", label: "Note", type: "textarea" }]} />}
      <Dialog open={!!recon} onOpenChange={(o) => !o && setRecon(null)} title={`Reconcile ${recon?.id ?? ""}`} description="Match this payment to an invoiced sales order." size="sm"
        footer={<><Button variant="ghost" onClick={() => setRecon(null)}>Cancel</Button><Button loading={rec.pending} disabled={note.trim().length < 5} onClick={() => recon && rec.run({ id: recon.id, salesOrderId: orderId || null, note })}>Reconcile</Button></>}>
        <div className="space-y-3"><Field label="Sales order"><NativeSelect value={orderId} onChange={(e) => setOrderId(e.target.value)}><option value="">Keep current</option>{openOrders.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</NativeSelect></Field><Field label="Note" required hint="At least 5 characters. Audited."><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field></div>
      </Dialog>
    </>
  );
}
