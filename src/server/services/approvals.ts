import { eq } from "drizzle-orm";
import * as s from "@/db/schema";
import { assert, audit, nextId, notify, PREFIX, type Ctx } from "../core";
import { addAllocation, changeContractRate, createOrder, publishRate, sendOrderToFarmers, setOrderStatus, type AllocationInput, type OrderInput, type RateInput } from "./procurement";
import { createAssignment, type AssignmentInput } from "./field";
import { decideAdjustment } from "./commerce";

export type ApprovalAction =
  | "procurement_order"
  | "order_dispatch"
  | "dispatch_assignments"
  | "price_change"
  | "contract_rate_change"
  | "farmer_account_review"
  | "maintenance_task"
  | "financial_adjustment"
  | "exception_draft";

export const APPROVAL_LABEL: Record<ApprovalAction, string> = {
  procurement_order: "Procurement order",
  order_dispatch: "Send order to farmers",
  dispatch_assignments: "Operator assignments",
  price_change: "Official price change",
  contract_rate_change: "Contract rate change",
  farmer_account_review: "New farmer account",
  maintenance_task: "Maintenance task",
  financial_adjustment: "Financial adjustment",
  exception_draft: "Draft exception",
};

export interface ApprovalRequest {
  actionType: ApprovalAction;
  title: string;
  relatedType?: string | null;
  relatedId?: string | null;
  payload: Record<string, unknown>;
  supporting?: { label: string; value: string }[];
  agentKey?: string | null;
}

export function requestApproval(ctx: Ctx, req: ApprovalRequest) {
  const id = nextId(ctx.db, PREFIX.approval);
  ctx.db.insert(s.approvals).values({
    id, actionType: req.actionType, title: req.title, relatedType: req.relatedType ?? null, relatedId: req.relatedId ?? null,
    requestedBy: ctx.actor, requestedByType: ctx.actorType === "agent" ? "agent" : "user", agentKey: req.agentKey ?? null,
    payload: req.payload, supporting: req.supporting ?? [], status: "pending", createdAt: ctx.now,
  }).run();
  audit(ctx, "approval.request", "approval", id, null, { actionType: req.actionType, title: req.title });
  notify(ctx, "approval_pending", `Approval requested: ${req.title}`, { body: `${APPROVAL_LABEL[req.actionType]} · requested by ${ctx.actor}`, link: `/approvals?id=${id}`, severity: "warning" });
  return { id };
}

/**
 * Applies an approval decision. Only on "approved" is the underlying action executed —
 * through the same domain services an administrator would use, so agents never bypass validation.
 */
export function decideApproval(ctx: Ctx, approvalId: string, decision: "approved" | "rejected" | "changes_requested", notes?: string) {
  const a = ctx.db.select().from(s.approvals).where(eq(s.approvals.id, approvalId)).get();
  assert(a, "Approval not found");
  assert(a.status === "pending", `Approval already ${a.status.replace("_", " ")}`);
  assert(ctx.actorType === "admin", "Only an administrator can decide approvals");
  if (decision !== "approved") assert(notes?.trim(), "Add a note explaining the decision");
  let resultRef: string | null = null;
  const p = a.payload as Record<string, unknown>;

  if (decision === "approved") {
    switch (a.actionType as ApprovalAction) {
      case "procurement_order": {
        if (p.orderId) {
          sendOrderToFarmers(ctx, p.orderId as string);
          resultRef = p.orderId as string;
        } else {
          const { id } = createOrder(ctx, { ...(p.order as OrderInput), status: "proposed", source: "agent" });
          for (const al of p.allocations as Omit<AllocationInput, "orderId">[]) addAllocation(ctx, { ...al, orderId: id });
          sendOrderToFarmers(ctx, id);
          resultRef = id;
        }
        break;
      }
      case "order_dispatch":
        sendOrderToFarmers(ctx, p.orderId as string);
        resultRef = p.orderId as string;
        break;
      case "dispatch_assignments": {
        const ids = (p.assignments as AssignmentInput[]).map((x) => createAssignment(ctx, x).id);
        resultRef = ids.join(", ");
        break;
      }
      case "price_change":
        resultRef = publishRate(ctx, p.rate as RateInput, (p.reason as string) ?? "Approved price suggestion").id;
        break;
      case "contract_rate_change":
        changeContractRate(ctx, p.contractId as string, p.newRate as number, (p.reason as string) ?? "Approved");
        resultRef = p.contractId as string;
        break;
      case "farmer_account_review": {
        const f = ctx.db.select().from(s.farmers).where(eq(s.farmers.id, p.farmerId as string)).get();
        assert(f, "Farmer not found");
        ctx.db.update(s.farmers).set({ accountStatus: "active", verificationStatus: f.verificationStatus === "unverified" ? "pending" : f.verificationStatus, updatedAt: ctx.now }).where(eq(s.farmers.id, f.id)).run();
        audit(ctx, "farmer.activate", "farmer", f.id, { accountStatus: f.accountStatus }, { accountStatus: "active" });
        resultRef = f.id;
        break;
      }
      case "maintenance_task":
        ctx.db.update(s.maintenanceRecords).set({ status: "scheduled" }).where(eq(s.maintenanceRecords.id, p.maintenanceId as string)).run();
        resultRef = p.maintenanceId as string;
        break;
      case "financial_adjustment":
        decideAdjustment(ctx, p.ledgerId as string, true);
        resultRef = p.ledgerId as string;
        break;
      case "exception_draft":
        ctx.db.update(s.exceptions).set({ status: "open" }).where(eq(s.exceptions.id, p.exceptionId as string)).run();
        resultRef = p.exceptionId as string;
        break;
    }
  } else {
    // an order sent for approval goes back to "proposed" so it can be edited and resubmitted
    if ((a.actionType === "order_dispatch" || a.actionType === "procurement_order") && p.orderId) {
      const o = ctx.db.select().from(s.procurementOrders).where(eq(s.procurementOrders.id, p.orderId as string)).get();
      if (o?.status === "awaiting_approval") setOrderStatus(ctx, o.id, "proposed", `Approval ${decision.replace("_", " ")}: ${notes}`);
    }
  }
  if (decision === "rejected") {
    switch (a.actionType as ApprovalAction) {
      case "maintenance_task":
        ctx.db.update(s.maintenanceRecords).set({ status: "cancelled", notes: `Rejected: ${notes}` }).where(eq(s.maintenanceRecords.id, p.maintenanceId as string)).run();
        break;
      case "financial_adjustment":
        decideAdjustment(ctx, p.ledgerId as string, false);
        break;
      case "exception_draft":
        ctx.db.update(s.exceptions).set({ status: "closed", resolutionNotes: `Draft rejected by administrator: ${notes}` }).where(eq(s.exceptions.id, p.exceptionId as string)).run();
        break;
      case "farmer_account_review":
        ctx.db.update(s.farmers).set({ accountStatus: "inactive", notes: `Account review rejected: ${notes}` }).where(eq(s.farmers.id, p.farmerId as string)).run();
        break;
    }
  }

  ctx.db.update(s.approvals).set({ status: decision, decidedBy: ctx.actor, decidedAt: ctx.now, notes: notes ?? null, resultRef }).where(eq(s.approvals.id, approvalId)).run();
  // close the loop on agent activity waiting for this approval
  const acts = ctx.db.select().from(s.agentActivities).where(eq(s.agentActivities.approvalId, approvalId)).all();
  for (const act of acts)
    ctx.db.update(s.agentActivities).set({ status: decision === "approved" ? "completed" : decision === "rejected" ? "failed" : "needs_attention", completedAt: ctx.now, result: `${act.result ?? ""} — Administrator ${decision.replace("_", " ")}${resultRef ? ` (${resultRef})` : ""}` }).where(eq(s.agentActivities.id, act.id)).run();
  audit(ctx, `approval.${decision}`, "approval", approvalId, { status: "pending" }, { status: decision, resultRef }, notes);
  return { resultRef };
}
