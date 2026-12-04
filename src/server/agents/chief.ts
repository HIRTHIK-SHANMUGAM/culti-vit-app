import "server-only";
import { desc } from "drizzle-orm";
import * as s from "@/db/schema";
import { can, type Permission } from "@/lib/rbac";
import { addDays, todayISO } from "@/lib/utils";
import { statusMeta } from "@/lib/status";
import { dashboardData, farmerPayables, parseRange } from "../queries/metrics";
import { evaluateMaintenanceRules } from "../services/production";
import { getSetting, type Tx } from "../core";
import { answerEconomics } from "./economics";
import { answerLand } from "./land";
import { inr, kg, tonnes, type Answer } from "./runtime";

export const EXAMPLE_PROMPTS = [
  "Give me today's operations brief",
  "How much raw material do we have in stock?",
  "Which farmers supply the most?",
  "What is the cost per unit of fuel pellets?",
  "Which product has the best margin?",
  "Is survey 124/2A in Pudhupalayam in the registry?",
  "Which machines need maintenance?",
  "Show open exceptions",
  "What approvals are waiting for me?",
  "Which farmers are owed money?",
  "What collections are scheduled?",
];

const label = (v: string) => statusMeta(v).label;
const denied = (what: string, perm: string): Answer => ({ agent: "chief", intent: "forbidden", title: "Not available for your role", blocks: [{ type: "text", text: `Your role does not have access to ${what} (${perm}). Ask an administrator if you need it — the assistant only reads what the signed-in role may see.` }], sources: [] });

/**
 * "Ask FibreFlow — Chief Operations Agent". SIMULATED: a deterministic intent router over the live database.
 * No language model is called. Every answer lists its source records and respects the signed-in role.
 */
export function askFibreFlow(db: Tx, question: string, role: string): Answer {
  const q = question.toLowerCase().trim();
  const need = (p: Permission) => can(role, p);
  const today = todayISO();
  const none = (a: Answer) => a;

  if (!q || /^(help|hi|hello|hey)\b|what can you|what do you do/.test(q)) {
    return { agent: "chief", intent: "help", title: "What I can answer", blocks: [{ type: "text", text: "I answer from FibreFlow's live demo data, using the same calculation rules as the rest of the app. I can read — I cannot change anything. Try:" }, { type: "list", items: EXAMPLE_PROMPTS }], sources: [] };
  }

  if (/\b(land|survey|registry|parcel|acre|acres|s\.no)\b/.test(q) || /\d+\s*\/\s*\d*[a-z]/i.test(q)) return need("land:view") ? answerLand(db, question) : denied("land data", "land:view");

  if (/margin|profit|cost per|cost of|economics|revenue|invoice|realis|realiz|receivable|outstanding|cash/.test(q) && !/owed|payable/.test(q)) return need("economics:view") ? answerEconomics(question) : denied("product economics", "economics:view");

  if (/brief|summary|overview|today|status|how are we|dashboard/.test(q) && !/collection|dispatch|schedule/.test(q)) {
    if (!need("dashboard:view")) return denied("the dashboard", "dashboard:view");
    const d = dashboardData(parseRange("7d"));
    const k = d.kpi;
    return none({ agent: "chief", intent: "daily_brief", title: `Operations brief · ${today}`,
      blocks: [
        { type: "metrics", items: [{ label: "Raw stock", value: tonnes(k.rawStock), hint: `${tonnes(k.reserved)} reserved` }, { label: "Open orders", value: String(k.openOrders) }, { label: "Machines running", value: `${k.machinesRunning} / ${k.machinesTotal}` }, { label: "Pending approvals", value: String(k.pendingApprovals), tone: k.pendingApprovals ? "warn" : "ok" }, { label: "Open exceptions", value: String(k.openExceptions), hint: `${k.criticalExceptions} high / critical`, tone: k.criticalExceptions ? "bad" : undefined }, { label: "Realised revenue (7 d)", value: inr(k.realized) }] },
        { type: "list", items: d.alerts.slice(0, 6).map((a) => `${a.kind}: ${a.title}`) },
        { type: "text", text: `${k.incompleteCostBatches ? `${k.incompleteCostBatches} recent batch(es) have incomplete costs. ` : ""}Farmer payables pending: ${inr(k.payablesPending)}.` },
      ],
      sources: [{ label: "Command Center", href: "/dashboard" }, { label: "Exceptions", href: "/exceptions" }, { label: "Approvals", href: "/approvals" }], followUps: ["What approvals are waiting for me?", "Show open exceptions"] });
  }

  if (/stock|inventory|raw material|how much .* (have|in)/.test(q)) {
    if (!need("inventory:view")) return denied("inventory", "inventory:view");
    const mats = db.select().from(s.materialTypes).all();
    const lots = db.select().from(s.inventoryLots).all();
    const low = (getSetting(db, "thresholds", { lowInventoryKg: 3000 }) as { lowInventoryKg: number }).lowInventoryKg;
    const rows = mats.map((m) => { const l = lots.filter((x) => x.materialTypeId === m.id); return { m: m.name, a: l.reduce((t, x) => t + x.availableKg, 0), r: l.reduce((t, x) => t + x.reservedKg, 0) }; }).filter((x) => x.a || x.r);
    const total = rows.reduce((a, x) => a + x.a, 0);
    return { agent: "chief", intent: "inventory", title: "Raw material inventory", blocks: [{ type: "metrics", items: [{ label: "Available", value: tonnes(total) }, { label: "Reserved for batches", value: tonnes(rows.reduce((a, x) => a + x.r, 0)) }, { label: "Lots", value: String(lots.filter((l) => l.availableKg > 0).length) }] }, { type: "bar", title: "Available by material", items: rows.sort((a, b) => b.a - a.a).map((x) => ({ label: x.m, value: x.a, display: `${kg(x.a)}${x.a < low ? " ⚠ low" : ""}` })) }, { type: "text", text: `Low-stock threshold is ${kg(low)} per material.` }], sources: [{ label: "Inventory", href: "/inventory" }], followUps: ["Which machines need maintenance?"] };
  }

  if (/owe|payable|pay(ment)? (pending|due)|unpaid|money/.test(q)) {
    if (!need("finance:view")) return denied("finance", "finance:view");
    const p = farmerPayables().filter((f) => f.pending > 0.5).sort((a, b) => b.pending - a.pending);
    return { agent: "finance", intent: "payables", title: `${p.length} farmers are owed ${inr(p.reduce((a, x) => a + x.pending, 0))}`, blocks: [{ type: "table", columns: ["Farmer", "Village", "Payable now", "Oldest unpaid"], rows: p.slice(0, 8).map((f) => [f.fullName, f.village, inr(f.pending), f.oldestUnpaid ?? "—"]) }, { type: "text", text: "Payments are recorded in the ledger by Finance; FibreFlow does not move money." }], sources: [{ label: "Finance · payables", href: "/finance?tab=payables" }] };
  }

  const fid = /frm-\d{4}/i.exec(question)?.[0].toUpperCase();
  if (fid || /farmer|supplier|supply|suppl/.test(q)) {
    if (!need("farmers:view")) return denied("farmer records", "farmers:view");
    const farmers = db.select().from(s.farmers).all();
    const cols = db.select().from(s.collectionRecords).all();
    const named = fid ? farmers.find((f) => f.id === fid) : farmers.find((f) => q.includes(f.fullName.toLowerCase()));
    if (named) {
      const mine = cols.filter((c) => c.farmerId === named.id);
      const pay = need("finance:view") ? farmerPayables().find((f) => f.id === named.id) : null;
      const parcels = db.select().from(s.landParcels).all().filter((p) => p.farmerId === named.id);
      return { agent: "chief", intent: "farmer_profile", title: named.fullName, blocks: [{ type: "metrics", items: [{ label: "Status", value: label(named.accountStatus) }, { label: "Village", value: named.village }, { label: "Supplied (accepted)", value: kg(mine.reduce((a, c) => a + c.acceptedKg, 0)), hint: `${mine.length} collections` }, { label: "Land", value: `${parcels.reduce((a, p) => a + (p.registryAreaAcres ?? p.declaredAreaAcres ?? 0), 0).toFixed(1)} ac`, hint: `${parcels.length} parcel(s)` }, ...(pay ? [{ label: "Payable now", value: inr(pay.pending), tone: (pay.pending > 0.5 ? "warn" : "ok") as "warn" | "ok" }] : [])] }], sources: [{ label: named.id, href: `/farmers/${named.id}` }] };
    }
    if (/how many|count|number of/.test(q)) {
      const by = new Map<string, number>(); for (const f of farmers) by.set(f.accountStatus, (by.get(f.accountStatus) ?? 0) + 1);
      return { agent: "chief", intent: "farmer_count", title: `${farmers.length} farmers registered`, blocks: [{ type: "bar", title: "By account status", items: [...by.entries()].map(([k, v]) => ({ label: label(k), value: v, display: String(v) })) }], sources: [{ label: "Farmers", href: "/farmers" }] };
    }
    const by = new Map<string, number>(); for (const c of cols) by.set(c.farmerId, (by.get(c.farmerId) ?? 0) + c.acceptedKg);
    const top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    const name = new Map(farmers.map((f) => [f.id, f]));
    return { agent: "chief", intent: "top_farmers", title: "Top suppliers by accepted quantity", blocks: [{ type: "bar", title: "Accepted kg (all time)", items: top.map(([id, v]) => ({ label: `${name.get(id)?.fullName ?? id} · ${name.get(id)?.village ?? ""}`, value: v, display: kg(v) })) }], sources: top.slice(0, 3).map(([id]) => ({ label: id, href: `/farmers/${id}` })), followUps: ["Which farmers are owed money?"] };
  }

  const oid = /po-\d{4}/i.exec(question)?.[0].toUpperCase();
  if (oid || /order|procure/.test(q)) {
    if (!need("procurement:view")) return denied("procurement", "procurement:view");
    const mats = new Map(db.select().from(s.materialTypes).all().map((m) => [m.id, m.name]));
    const orders = db.select().from(s.procurementOrders).orderBy(desc(s.procurementOrders.orderDate)).all();
    const list = (oid ? orders.filter((o) => o.id === oid) : orders.filter((o) => !["completed", "cancelled"].includes(o.status)));
    return { agent: "procurement", intent: "orders", title: oid ? `Order ${oid}` : `${list.length} open procurement orders`, blocks: list.length ? [{ type: "table", columns: ["Order", "Material", "Qty", "Required by", "Status"], rows: list.slice(0, 10).map((o) => [o.id, mats.get(o.materialTypeId) ?? "", kg(o.requiredQtyKg), o.requiredDate, label(o.status)]) }] : [{ type: "text", text: "No matching orders." }], sources: list.slice(0, 3).map((o) => ({ label: o.id, href: `/procurement/${o.id}` })), followUps: ["What collections are scheduled?"] };
  }

  if (/collect|dispatch|schedule|assign|operator|tomorrow/.test(q)) {
    if (!need("dispatch:view")) return denied("dispatch", "dispatch:view");
    const farmers = new Map(db.select().from(s.farmers).all().map((f) => [f.id, f.fullName]));
    const ops = new Map(db.select().from(s.operators).all().map((o) => [o.id, o.name]));
    const rows = db.select().from(s.collectionAssignments).all().filter((a) => ["scheduled", "in_progress", "delayed"].includes(a.status)).sort((a, b) => (a.scheduledDate + a.scheduledTime < b.scheduledDate + b.scheduledTime ? -1 : 1));
    return { agent: "dispatch", intent: "collections", title: `${rows.length} upcoming collections`, blocks: rows.length ? [{ type: "table", columns: ["When", "Farmer", "Operator", "Qty", "Status"], rows: rows.map((a) => [`${a.scheduledDate} ${a.scheduledTime}`, farmers.get(a.farmerId) ?? a.farmerId, ops.get(a.operatorId ?? "") ?? "—", kg(a.expectedQtyKg), label(a.status)]) }] : [{ type: "text", text: "Nothing is scheduled." }], sources: [{ label: "Dispatch", href: "/dispatch" }], followUps: [`Plan collections for ${addDays(today, 1)}`] };
  }

  if (/machine|maintenance|service|sensor|downtime/.test(q)) {
    if (!need("production:view")) return denied("production", "production:view");
    const ms = db.select().from(s.machines).all();
    const f = evaluateMaintenanceRules(db, today);
    return { agent: "maintenance", intent: "maintenance", title: f.length ? `${f.length} maintenance finding(s)` : "No maintenance findings", blocks: [{ type: "table", columns: ["Machine", "Status", "Hours since service", "Interval"], rows: ms.map((m) => [m.name, label(m.status), `${(m.operatingHours - m.lastServiceHours).toFixed(1)} h`, `${m.serviceIntervalHours} h`]) }, ...(f.length ? [{ type: "list" as const, items: f.map((x) => `${x.machineName}: ${x.detail} — ${x.rule}`) }] : []), { type: "text", text: "Findings come from transparent rules (service interval, scheduled dates, simulated sensor limits) — not predictive AI." }], sources: [{ label: "Maintenance", href: "/maintenance" }, { label: "Machines", href: "/machines" }] };
  }

  if (/batch|production|output|yield|produced/.test(q)) {
    if (!need("production:view")) return denied("production", "production:view");
    const prods = new Map(db.select().from(s.products).all().map((p) => [p.id, p]));
    const bs = db.select().from(s.productionBatches).orderBy(desc(s.productionBatches.startAt)).all().slice(0, 8);
    return { agent: "production", intent: "production", title: "Recent production batches", blocks: [{ type: "table", columns: ["Batch", "Product", "Input", "Output", "Yield", "Status"], rows: bs.map((b) => [b.id, prods.get(b.productId)?.name ?? "", kg(b.inputQtyKg), b.outputQty ? `${Math.round(b.outputQty).toLocaleString("en-IN")} ${prods.get(b.productId)?.unit ?? ""}` : "—", b.outputQty ? `${((b.outputQty / b.inputQtyKg) * 100).toFixed(0)}%` : "—", label(b.status)]) }], sources: bs.slice(0, 3).map((b) => ({ label: b.id, href: `/production/${b.id}` })) };
  }

  if (/exception|issue|problem|alert|anomal/.test(q)) {
    if (!need("exceptions:view")) return denied("exceptions", "exceptions:view");
    const ex = db.select().from(s.exceptions).all().filter((e) => ["open", "acknowledged", "in_progress", "waiting"].includes(e.status));
    const rank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
    ex.sort((a, b) => rank[a.severity] - rank[b.severity]);
    return { agent: "exceptions", intent: "exceptions", title: `${ex.length} open exceptions`, blocks: ex.length ? [{ type: "table", columns: ["ID", "Exception", "Severity", "Status"], rows: ex.slice(0, 10).map((e) => [e.id, e.title, label(e.severity), label(e.status)]) }] : [{ type: "text", text: "No open exceptions." }], sources: [{ label: "Exception Center", href: "/exceptions" }] };
  }

  if (/approv|pending|waiting for me/.test(q)) {
    if (!need("approvals:view")) return denied("approvals", "approvals:view");
    const ap = db.select().from(s.approvals).all().filter((a) => a.status === "pending");
    return { agent: "chief", intent: "approvals", title: `${ap.length} approvals waiting`, blocks: ap.length ? [{ type: "table", columns: ["ID", "Request", "Requested by"], rows: ap.map((a) => [a.id, a.title, a.requestedBy]) }, { type: "text", text: "AI agents can only propose — nothing below happens until you approve it." }] : [{ type: "text", text: "Nothing is waiting." }], sources: ap.slice(0, 4).map((a) => ({ label: a.id, href: `/approvals?id=${a.id}` })) };
  }

  if (/call/.test(q)) {
    if (!need("calls:view")) return denied("calls", "calls:view");
    const cs = db.select().from(s.callRecords).orderBy(desc(s.callRecords.startedAt)).limit(8).all();
    return { agent: "voice", intent: "calls", title: "Recent AI calls (simulated)", blocks: [{ type: "table", columns: ["Call", "Caller", "Status", "Result"], rows: cs.map((c) => [c.id, c.callerName ?? c.phone, label(c.status), c.accountResult ?? "—"]) }], sources: [{ label: "AI Calls", href: "/calls" }] };
  }

  return { agent: "chief", intent: "unknown", title: "I could not match that question", blocks: [{ type: "text", text: "I answer from FibreFlow's data on stock, farmers, land, orders, collections, production, machines, product economics, finance, exceptions and approvals. Try one of these:" }, { type: "list", items: EXAMPLE_PROMPTS.slice(0, 6) }], sources: [] };
}
