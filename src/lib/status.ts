import type { Tone } from "@/components/ui";

/**
 * Single source of truth for status labels and colours.
 * Green: completed/active/approved · Amber: pending/warning · Red: failed/critical/rejected
 * Blue: info/scheduled/in progress · Grey: inactive/draft/archived. Text always accompanies colour.
 */
const MAP: Record<string, [string, Tone]> = {
  // generic
  active: ["Active", "ok"], inactive: ["Inactive", "neutral"], pending: ["Pending", "warn"], suspended: ["Suspended", "bad"],
  completed: ["Completed", "ok"], approved: ["Approved", "ok"], rejected: ["Rejected", "bad"], failed: ["Failed", "bad"],
  draft: ["Draft", "neutral"], cancelled: ["Cancelled", "neutral"], archived: ["Archived", "neutral"], planned: ["Planned", "neutral"],
  scheduled: ["Scheduled", "info"], in_progress: ["In progress", "info"], delayed: ["Delayed", "bad"], overdue: ["Overdue", "bad"],
  changes_requested: ["Changes requested", "warn"], unassigned: ["Unassigned", "warn"],
  // verification
  verified: ["Verified", "ok"], unverified: ["Unverified", "neutral"],
  farmer_declared: ["Farmer declared", "neutral"], mock_registry_match: ["Mock registry match", "info"], pending_verification: ["Pending verification", "warn"],
  admin_verified: ["Administrator verified", "ok"], match_not_found: ["Match not found", "bad"],
  // orders
  proposed: ["Proposed", "neutral"], awaiting_approval: ["Awaiting approval", "warn"], sent_to_farmer: ["Sent to farmer", "info"], sent: ["Sent", "info"],
  accepted: ["Accepted", "ok"], declined: ["Declined", "bad"], collected: ["Collected", "info"], quality_checked: ["Quality checked", "info"],
  // collections / quality
  partial: ["Partial", "warn"], pass: ["Pass", "ok"], conditional: ["Conditional", "warn"], fail: ["Fail", "bad"],
  // machines
  running: ["Running", "ok"], idle: ["Idle", "info"], offline: ["Offline", "bad"], maintenance: ["Maintenance", "warn"], down: ["Down", "bad"],
  connected: ["Connected", "ok"], simulated: ["Simulated", "warn"], not_connected: ["Not connected", "neutral"],
  // inventory
  available: ["Available", "ok"], reserved: ["Reserved", "info"], depleted: ["Depleted", "neutral"], quarantined: ["Quarantined", "bad"], in_use: ["In use", "info"],
  // sales/finance
  confirmed: ["Confirmed", "info"], dispatched: ["Dispatched", "info"], delivered: ["Delivered", "ok"], not_invoiced: ["Not invoiced", "neutral"], invoiced: ["Invoiced", "info"],
  unpaid: ["Unpaid", "warn"], paid: ["Paid", "ok"], pending_approval: ["Pending approval", "warn"],
  // exceptions
  open: ["Open", "bad"], acknowledged: ["Acknowledged", "warn"], waiting: ["Waiting", "neutral"], resolved: ["Resolved", "ok"], closed: ["Closed", "neutral"],
  low: ["Low", "neutral"], medium: ["Medium", "warn"], high: ["High", "bad"], critical: ["Critical", "bad"], normal: ["Normal", "neutral"], urgent: ["Urgent", "bad"],
  // calls / agents
  missed: ["Missed", "warn"], needs_review: ["Needs review", "warn"], reviewed: ["Reviewed", "ok"], not_required: ["Not required", "neutral"],
  working: ["Working", "info"], waiting_approval: ["Waiting for approval", "warn"], needs_attention: ["Needs attention", "warn"],
  on_leave: ["On leave", "neutral"], expired: ["Expired", "neutral"], superseded: ["Superseded", "neutral"], terminated: ["Terminated", "bad"],
};

export function statusMeta(s: string | null | undefined): { label: string; tone: Tone } {
  if (!s) return { label: "—", tone: "neutral" };
  const m = MAP[s];
  return m ? { label: m[0], tone: m[1] } : { label: s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()), tone: "neutral" };
}
