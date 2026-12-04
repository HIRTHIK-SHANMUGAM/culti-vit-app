/**
 * The FibreFlow AI agent roster. These agents are DEMONSTRATIONS: their behaviour is scripted
 * and rule-based over the real database. No language model or external AI service is called.
 * Each agent declares what it may do autonomously and what always requires human approval.
 */
export type AgentKey =
  | "chief" | "voice" | "account" | "land" | "procurement" | "dispatch" | "field" | "production" | "finance" | "economics" | "maintenance" | "exceptions";

export interface AgentMeta {
  key: AgentKey;
  name: string;
  initials: string;
  role: string;
  description: string;
  can: string[];
  needsApproval: string[];
  demo?: { label: string; href: string };
  color: string;
}

export const AGENTS: AgentMeta[] = [
  { key: "chief", name: "Chief Operations Agent", initials: "CO", color: "#0f9f6e", role: "Answers operational questions from live data and coordinates other agents.",
    description: "Summarises the state of the business, explains figures using the shared calculation rules, and points to the records behind every answer.",
    can: ["Read every module the signed-in role may view", "Produce daily briefs", "Explain KPIs with sources"], needsApproval: ["Never changes data directly"], demo: { label: "Ask FibreFlow", href: "/agents/ask" } },
  { key: "voice", name: "Voice Registration Agent", initials: "VR", color: "#257de0", role: "Handles inbound farmer calls and collects registration details.",
    description: "Simulated telephone agent. Captures name, village, survey number and crop details, then hands off to the Account and Land agents.",
    can: ["Create call records and transcripts", "Extract structured fields"], needsApproval: ["New farmer account activation"], demo: { label: "Run call simulation", href: "/agents/voice" } },
  { key: "account", name: "Farmer Account Agent", initials: "FA", color: "#6a4ce2", role: "Checks for existing accounts and prepares new ones.",
    description: "Looks up farmers by phone, flags possible duplicates without merging, and prepares pending accounts for administrator approval.",
    can: ["Duplicate detection", "Create pending farmer records"], needsApproval: ["Activate account", "Merge or edit existing farmers"] },
  { key: "land", name: "Land Intelligence Agent", initials: "LI", color: "#f2a600", role: "Matches declared land against the MOCK registry.",
    description: "Searches the simulated land registry by survey number and village, compares declared vs recorded areas and raises discrepancies.",
    can: ["Search mock registry", "Answer land questions", "Flag area discrepancies"], needsApproval: ["Mark land administrator-verified"], demo: { label: "Ask the land agent", href: "/agents/land" } },
  { key: "procurement", name: "Procurement Agent", initials: "PR", color: "#f47230", role: "Plans sourcing to meet raw material demand.",
    description: "Finds farmers with harvest-ready biomass near the plant, proposes allocations at contract or official rates and suggests price changes.",
    can: ["Draft procurement orders", "Rank farmers by supply and distance", "Suggest rates (rule-based)"], needsApproval: ["Create & send orders", "Change official prices"], demo: { label: "Plan a procurement", href: "/agents/procurement" } },
  { key: "dispatch", name: "Dispatch Agent", initials: "DS", color: "#257de0", role: "Builds collection schedules for operators and vehicles.",
    description: "Matches pending allocations to available field operators and vehicles by capacity and proximity, avoiding schedule clashes.",
    can: ["Propose operator & vehicle assignments", "Detect clashes"], needsApproval: ["Create assignments"], demo: { label: "Plan tomorrow's collections", href: "/agents/dispatch" } },
  { key: "field", name: "Field Verification Agent", initials: "FV", color: "#0f9f6e", role: "Checks collection records for consistency.",
    description: "Compares expected vs weighed quantities, verifies farmer confirmations and quality results after each collection.",
    can: ["Weight discrepancy checks", "Missing confirmation checks"], needsApproval: ["Adjust farmer payables"] },
  { key: "production", name: "Production Agent", initials: "PD", color: "#6a4ce2", role: "Monitors batches, shifts and yields.",
    description: "Summarises production output, yields and cost completeness, and highlights batches with missing cost components.",
    can: ["Summarise production", "Flag incomplete costs"], needsApproval: ["Alter batch records"] },
  { key: "finance", name: "Finance Agent", initials: "FN", color: "#f2a600", role: "Reconciles payments and tracks payables.",
    description: "Matches buyer payments to invoices, tracks overdue farmer payables and prepares adjustment requests.",
    can: ["Reconciliation checks", "Payable ageing"], needsApproval: ["Financial adjustments", "Payments"] },
  { key: "economics", name: "Product Economics Agent", initials: "PE", color: "#ee7fac", role: "Explains cost, revenue and margin per product.",
    description: "Answers profitability questions using the shared cost and revenue functions, always separating confirmed, invoiced and realized revenue.",
    can: ["Explain product cost and margin", "Compare products"], needsApproval: ["Never changes data"], demo: { label: "Ask about product economics", href: "/agents/economics" } },
  { key: "maintenance", name: "Maintenance Agent", initials: "MT", color: "#f47230", role: "Applies transparent maintenance rules.",
    description: "RULE-BASED, not predictive. Evaluates service intervals, scheduled dates and simulated sensor limits and drafts maintenance tasks.",
    can: ["Evaluate rules", "Draft maintenance tasks"], needsApproval: ["Schedule maintenance"], demo: { label: "Run maintenance rules", href: "/agents/maintenance" } },
  { key: "exceptions", name: "Exception Monitoring Agent", initials: "EX", color: "#c2312d", role: "Scans operations for anomalies.",
    description: "Runs checks across collections, inventory, finance and land and drafts exceptions for an administrator to confirm.",
    can: ["Run anomaly checks", "Draft exceptions"], needsApproval: ["Open exceptions"], demo: { label: "Scan for exceptions", href: "/agents/exceptions" } },
];

export const AGENT_META: Record<string, AgentMeta> = Object.fromEntries(AGENTS.map((a) => [a.key, a]));
