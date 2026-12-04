/** Workflow stage lists shared by UI steppers (mirrors server-side ORDER_FLOW / EXCEPTION_FLOW). */
export const ORDER_STAGES = ["draft", "proposed", "awaiting_approval", "sent_to_farmer", "accepted", "scheduled", "collected", "quality_checked", "completed"] as const;
export const EXCEPTION_STAGES = ["open", "acknowledged", "in_progress", "waiting", "resolved", "closed"] as const;
export const SALES_STAGES = ["draft", "confirmed", "dispatched", "delivered"] as const;
export const BATCH_STAGES = ["planned", "in_progress", "completed"] as const;
