import { and, eq, inArray } from "drizzle-orm";
import * as s from "@/db/schema";
import { farmerPayable, orderValue } from "@/lib/calc";
import { assert, audit, diff, event, nextId, notify, PREFIX, round, type Ctx } from "../core";

// ───────────────────────── Products ────────────────────────────────
export interface ProductInput {
  name: string;
  category: string;
  unit: string;
  description?: string | null;
  productionMethod?: string | null;
  machineType?: string | null;
  expectedYieldPct?: number | null;
  targetPrice: number;
  status?: string;
}
export function createProduct(ctx: Ctx, input: ProductInput) {
  assert(input.targetPrice > 0, "Target price must be positive");
  if (input.expectedYieldPct != null) assert(input.expectedYieldPct > 0 && input.expectedYieldPct <= 100, "Yield must be between 0 and 100%");
  const id = nextId(ctx.db, PREFIX.product, 3);
  ctx.db.insert(s.products).values({ id, ...input, description: input.description ?? null, productionMethod: input.productionMethod ?? null, machineType: input.machineType ?? null, expectedYieldPct: input.expectedYieldPct ?? null, status: input.status ?? "active", isDemo: ctx.actorType === "system" }).run();
  audit(ctx, "product.create", "product", id, null, { ...input });
  return { id };
}
export function updateProduct(ctx: Ctx, id: string, patch: Partial<ProductInput>) {
  const p = ctx.db.select().from(s.products).where(eq(s.products.id, id)).get();
  assert(p, "Product not found");
  const d = diff(p as unknown as Record<string, unknown>, patch as Record<string, unknown>);
  ctx.db.update(s.products).set(patch).where(eq(s.products.id, id)).run();
  audit(ctx, "product.update", "product", id, d.before, d.after);
}

// ───────────────────────── Buyers & sales ──────────────────────────
export interface BuyerInput { name: string; organization: string; contactName?: string | null; phone?: string | null; email?: string | null; address?: string | null; status?: string }
export function createBuyer(ctx: Ctx, input: BuyerInput) {
  const id = nextId(ctx.db, PREFIX.buyer, 3);
  ctx.db.insert(s.buyers).values({ id, ...input, contactName: input.contactName ?? null, phone: input.phone ?? null, email: input.email ?? null, address: input.address ?? null, status: input.status ?? "active", isDemo: ctx.actorType === "system" }).run();
  audit(ctx, "buyer.create", "buyer", id, null, { ...input });
  return { id };
}

export interface SalesOrderInput {
  buyerId: string;
  orderDate?: string;
  expectedDelivery?: string | null;
  items: { productLotId: string; qty: number; unitPrice: number }[];
  notes?: string | null;
  status?: "draft" | "confirmed";
}

/** Creates a sales order; finished-goods stock is decremented from the chosen product lots (no backorders). */
export function createSalesOrder(ctx: Ctx, input: SalesOrderInput) {
  const buyer = ctx.db.select().from(s.buyers).where(eq(s.buyers.id, input.buyerId)).get();
  assert(buyer, "Buyer not found");
  assert(buyer.status === "active", "Buyer is not active");
  assert(input.items.length > 0, "Add at least one item");
  const lots = new Map<string, typeof s.productLots.$inferSelect>();
  const need = new Map<string, number>();
  for (const it of input.items) {
    assert(it.qty > 0, "Item quantity must be positive");
    assert(it.unitPrice > 0, "Unit price must be positive");
    const l = ctx.db.select().from(s.productLots).where(eq(s.productLots.id, it.productLotId)).get();
    assert(l, `Product lot ${it.productLotId} not found`);
    need.set(l.id, (need.get(l.id) ?? 0) + it.qty);
    assert(need.get(l.id)! <= l.availableQty + 0.001, `Insufficient stock in ${l.id}: requested ${need.get(l.id)}, available ${l.availableQty}`);
    lots.set(l.id, l);
  }
  const id = nextId(ctx.db, PREFIX.salesOrder);
  const status = input.status ?? "confirmed";
  const orderDate = input.orderDate ?? ctx.now.slice(0, 10);
  ctx.db.insert(s.salesOrders).values({ id, buyerId: buyer.id, orderDate, expectedDelivery: input.expectedDelivery ?? null, status, invoiceRef: null, invoiceStatus: "not_invoiced", paymentStatus: "unpaid", notes: input.notes ?? null, isDemo: ctx.actorType === "system" }).run();
  for (const it of input.items) {
    const l = lots.get(it.productLotId)!;
    ctx.db.insert(s.salesOrderItems).values({ id: nextId(ctx.db, PREFIX.salesItem, 5), salesOrderId: id, productId: l.productId, productLotId: l.id, qty: it.qty, unitPrice: it.unitPrice, lineTotal: round(it.qty * it.unitPrice), unitCost: l.unitCost }).run();
    const cur = ctx.db.select().from(s.productLots).where(eq(s.productLots.id, l.id)).get()!;
    ctx.db.update(s.productLots).set({ availableQty: round(cur.availableQty - it.qty) }).where(eq(s.productLots.id, l.id)).run();
    ctx.db.insert(s.stockMovements).values({ id: nextId(ctx.db, PREFIX.movement, 5), lotType: "product", lotId: l.id, type: "sale", qty: -it.qty, refType: "sales_order", refId: id, reason: `Sold to ${buyer.organization}`, actor: ctx.actor, at: ctx.now }).run();
  }
  const value = orderValue(input.items.map((i) => ({ salesOrderId: id, productId: "", qty: i.qty, unitPrice: i.unitPrice, unitCost: 0 })));
  audit(ctx, "sales_order.create", "sales_order", id, null, { buyerId: buyer.id, value, items: input.items });
  event(ctx, "sale_recorded", `Sales order ${id} — ₹${value.toLocaleString("en-IN")}`, buyer.organization, `/sales/${id}`);
  return { id, value };
}

export function setSalesOrderStatus(ctx: Ctx, id: string, status: string) {
  const o = ctx.db.select().from(s.salesOrders).where(eq(s.salesOrders.id, id)).get();
  assert(o, "Sales order not found");
  assert(o.status !== "cancelled", "Order is cancelled");
  if (status === "cancelled") {
    assert(o.paymentStatus === "unpaid", "Cannot cancel an order that has received payment");
    for (const it of ctx.db.select().from(s.salesOrderItems).where(eq(s.salesOrderItems.salesOrderId, id)).all()) {
      const l = ctx.db.select().from(s.productLots).where(eq(s.productLots.id, it.productLotId)).get()!;
      ctx.db.update(s.productLots).set({ availableQty: round(l.availableQty + it.qty) }).where(eq(s.productLots.id, l.id)).run();
      ctx.db.insert(s.stockMovements).values({ id: nextId(ctx.db, PREFIX.movement, 5), lotType: "product", lotId: l.id, type: "release", qty: it.qty, refType: "sales_order", refId: id, reason: "Sales order cancelled", actor: ctx.actor, at: ctx.now }).run();
    }
  }
  ctx.db.update(s.salesOrders).set({ status }).where(eq(s.salesOrders.id, id)).run();
  audit(ctx, "sales_order.status", "sales_order", id, { status: o.status }, { status });
}

export function invoiceSalesOrder(ctx: Ctx, id: string) {
  const o = ctx.db.select().from(s.salesOrders).where(eq(s.salesOrders.id, id)).get();
  assert(o, "Sales order not found");
  assert(["confirmed", "dispatched", "delivered"].includes(o.status), "Only confirmed orders can be invoiced");
  assert(o.invoiceStatus !== "invoiced", "Already invoiced");
  const ref = nextId(ctx.db, PREFIX.invoice, 5);
  ctx.db.update(s.salesOrders).set({ invoiceStatus: "invoiced", invoiceRef: ref }).where(eq(s.salesOrders.id, id)).run();
  audit(ctx, "sales_order.invoice", "sales_order", id, { invoiceStatus: o.invoiceStatus }, { invoiceStatus: "invoiced", invoiceRef: ref });
  return { invoiceRef: ref };
}

export function salesOrderBalance(ctx: Pick<Ctx, "db">, id: string) {
  const items = ctx.db.select().from(s.salesOrderItems).where(eq(s.salesOrderItems.salesOrderId, id)).all();
  const value = orderValue(items);
  const paid = ctx.db.select().from(s.payments).where(and(eq(s.payments.salesOrderId, id), eq(s.payments.status, "completed"))).all().reduce((a, p) => a + p.amount, 0);
  return { value, paid: round(paid), due: round(value - paid) };
}

export function recordBuyerPayment(ctx: Ctx, input: { salesOrderId: string; amount: number; date: string; reference?: string; method?: string }) {
  const o = ctx.db.select().from(s.salesOrders).where(eq(s.salesOrders.id, input.salesOrderId)).get();
  assert(o, "Sales order not found");
  assert(o.invoiceStatus === "invoiced", "Invoice the order before recording payment");
  assert(input.amount > 0, "Payment amount must be positive");
  const bal = salesOrderBalance(ctx, o.id);
  assert(input.amount <= bal.due + 0.01, `Payment ₹${input.amount} exceeds outstanding balance ₹${bal.due}`);
  const id = nextId(ctx.db, PREFIX.payment, 5);
  ctx.db.insert(s.payments).values({ id, partyType: "buyer", partyId: o.buyerId, salesOrderId: o.id, amount: input.amount, date: input.date, status: "completed", method: input.method ?? "bank_transfer", reference: input.reference || id, reconciled: true }).run();
  const due = round(bal.due - input.amount);
  ctx.db.update(s.salesOrders).set({ paymentStatus: due <= 0.01 ? "paid" : "partial" }).where(eq(s.salesOrders.id, o.id)).run();
  audit(ctx, "payment.buyer", "payment", id, null, { salesOrderId: o.id, amount: input.amount });
  event(ctx, "buyer_payment", `Buyer payment received ₹${input.amount.toLocaleString("en-IN")}`, `${o.id}`, `/sales/${o.id}`);
  return { id };
}

// ───────────────────────── Farmer payments & ledger ────────────────
export function farmerBalance(ctx: Pick<Ctx, "db">, farmerId: string) {
  return farmerPayable(ctx.db.select().from(s.farmerLedger).where(eq(s.farmerLedger.farmerId, farmerId)).all());
}

export function recordFarmerPayment(ctx: Ctx, input: { farmerId: string; amount: number; date: string; reference?: string; method?: string; note?: string }) {
  assert(input.amount > 0, "Payment amount must be positive");
  const bal = farmerBalance(ctx, input.farmerId);
  assert(input.amount <= bal.pending + 0.01, `Payment ₹${input.amount} exceeds pending payable ₹${bal.pending}`);
  const id = nextId(ctx.db, PREFIX.payment, 5);
  const ref = input.reference || `FP-${id.slice(4)}`;
  ctx.db.insert(s.payments).values({ id, partyType: "farmer", partyId: input.farmerId, salesOrderId: null, amount: input.amount, date: input.date, status: "completed", method: input.method ?? "bank_transfer", reference: ref, reconciled: true }).run();
  ctx.db.insert(s.farmerLedger).values({ id: nextId(ctx.db, PREFIX.ledger, 5), farmerId: input.farmerId, type: "payment", collectionId: null, orderId: null, amount: input.amount, direction: "debit", date: input.date, status: "approved", reference: ref, note: input.note ?? "Farmer payment (simulated transfer — not connected to a payment gateway)" }).run();
  audit(ctx, "payment.farmer", "payment", id, { pending: bal.pending }, { amount: input.amount, pending: round(bal.pending - input.amount) });
  event(ctx, "farmer_payment", `Farmer payment recorded ₹${input.amount.toLocaleString("en-IN")}`, input.farmerId, `/farmers/${input.farmerId}?tab=finance`);
  return { id };
}

/** Adjustments always start as pending and only count toward payables once approved. */
export function requestAdjustment(ctx: Ctx, input: { farmerId: string; amount: number; direction: "credit" | "debit"; reason: string; collectionId?: string | null }) {
  assert(input.amount > 0, "Amount must be positive");
  assert(input.reason?.trim().length >= 5, "Reason required");
  const id = nextId(ctx.db, PREFIX.ledger, 5);
  ctx.db.insert(s.farmerLedger).values({ id, farmerId: input.farmerId, type: "adjustment", collectionId: input.collectionId ?? null, orderId: null, amount: input.amount, direction: input.direction, date: ctx.now.slice(0, 10), status: "pending_approval", reference: id, note: input.reason }).run();
  audit(ctx, "ledger.adjustment_request", "farmer_ledger", id, null, { ...input });
  return { id };
}
export function decideAdjustment(ctx: Ctx, ledgerId: string, approve: boolean) {
  const l = ctx.db.select().from(s.farmerLedger).where(eq(s.farmerLedger.id, ledgerId)).get();
  assert(l && l.status === "pending_approval", "Adjustment not pending");
  ctx.db.update(s.farmerLedger).set({ status: approve ? "approved" : "rejected" }).where(eq(s.farmerLedger.id, ledgerId)).run();
  audit(ctx, approve ? "ledger.adjustment_approve" : "ledger.adjustment_reject", "farmer_ledger", ledgerId, { status: l.status }, { status: approve ? "approved" : "rejected" });
}

export interface ExpenseInput { category: string; relatedType?: string | null; relatedId?: string | null; amount: number; date: string; description: string; isEstimate?: boolean }
export function recordExpense(ctx: Ctx, input: ExpenseInput) {
  assert(input.amount > 0, "Amount must be positive");
  const id = nextId(ctx.db, PREFIX.expense, 5);
  ctx.db.insert(s.expenses).values({ id, ...input, relatedType: input.relatedType ?? null, relatedId: input.relatedId ?? null, isEstimate: input.isEstimate ?? false }).run();
  audit(ctx, "expense.create", "expense", id, null, { ...input });
  return { id };
}

// ───────────────────────── Exceptions ──────────────────────────────
export const EXCEPTION_FLOW = ["open", "acknowledged", "in_progress", "waiting", "resolved", "closed"] as const;
const PROTECTED = new Set(["finance", "farmer_land"]);

export interface ExceptionInput {
  title: string;
  category: string;
  severity: string;
  relatedType?: string | null;
  relatedId?: string | null;
  description: string;
  evidence?: Record<string, string | number | null>;
  assignedTo?: string | null;
  dueDate?: string | null;
  status?: string;
  source?: string;
  ruleKey?: string | null;
}
export function createException(ctx: Ctx, input: ExceptionInput) {
  const id = nextId(ctx.db, PREFIX.exception);
  ctx.db.insert(s.exceptions).values({ id, ...input, relatedType: input.relatedType ?? null, relatedId: input.relatedId ?? null, evidence: input.evidence ?? {}, assignedTo: input.assignedTo ?? null, dueDate: input.dueDate ?? null, status: input.status ?? "open", source: input.source ?? "admin", ruleKey: input.ruleKey ?? null, createdAt: ctx.now }).run();
  audit(ctx, "exception.create", "exception", id, null, { title: input.title, severity: input.severity, status: input.status ?? "open" });
  if (input.severity === "critical" || input.severity === "high") notify(ctx, "exception", `${input.severity.toUpperCase()}: ${input.title}`, { link: `/exceptions/${id}`, severity: input.severity === "critical" ? "critical" : "warning" });
  return { id };
}

export function updateException(ctx: Ctx, id: string, patch: { status?: string; assignedTo?: string | null; severity?: string; resolutionNotes?: string | null; dueDate?: string | null }, opts: { confirmed?: boolean } = {}) {
  const e = ctx.db.select().from(s.exceptions).where(eq(s.exceptions.id, id)).get();
  assert(e, "Exception not found");
  if (patch.status && ["resolved", "closed"].includes(patch.status)) {
    assert((patch.resolutionNotes ?? e.resolutionNotes)?.trim(), "Resolution notes are required to resolve or close an exception");
    if (PROTECTED.has(e.category) || ["high", "critical"].includes(e.severity))
      assert(opts.confirmed && ctx.actorType === "admin", "Financial, land-related and serious discrepancies require explicit administrator confirmation to close");
  }
  const d = diff(e as unknown as Record<string, unknown>, patch as Record<string, unknown>);
  if (!d.changed) return;
  ctx.db.update(s.exceptions).set(patch).where(eq(s.exceptions.id, id)).run();
  const parts: string[] = [];
  if (patch.status && patch.status !== e.status) parts.push(`Status ${e.status} → ${patch.status}`);
  if (patch.assignedTo !== undefined && patch.assignedTo !== e.assignedTo) parts.push(`Assigned to ${patch.assignedTo ?? "nobody"}`);
  if (patch.severity && patch.severity !== e.severity) parts.push(`Severity ${e.severity} → ${patch.severity}`);
  if (parts.length) ctx.db.insert(s.exceptionComments).values({ id: nextId(ctx.db, PREFIX.comment, 5), exceptionId: id, author: ctx.actor, body: parts.join(" · "), kind: "status", at: ctx.now }).run();
  audit(ctx, "exception.update", "exception", id, d.before, d.after);
}

export function commentException(ctx: Ctx, id: string, body: string) {
  assert(body?.trim(), "Comment cannot be empty");
  ctx.db.insert(s.exceptionComments).values({ id: nextId(ctx.db, PREFIX.comment, 5), exceptionId: id, author: ctx.actor, body: body.trim().slice(0, 2000), kind: "comment", at: ctx.now }).run();
}

export function openExceptionByRule(ctx: Pick<Ctx, "db">, ruleKey: string) {
  return ctx.db.select().from(s.exceptions).where(and(eq(s.exceptions.ruleKey, ruleKey), inArray(s.exceptions.status, ["draft", "open", "acknowledged", "in_progress", "waiting"]))).get();
}
