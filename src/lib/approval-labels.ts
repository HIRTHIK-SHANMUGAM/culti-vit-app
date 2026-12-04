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
