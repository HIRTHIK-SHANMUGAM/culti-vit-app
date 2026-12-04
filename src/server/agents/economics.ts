import "server-only";
import { COST_LABELS } from "@/lib/calc";
import { productEconomics } from "../queries/metrics";
import { inr, inr2, kg, type Answer } from "./runtime";

type Row = ReturnType<typeof productEconomics>["rows"][number];
const links = (r?: Row) => [{ label: r ? `${r.name} economics` : "Product Economics", href: "/economics" }, ...(r ? [{ label: r.name, href: `/products/${r.id}` }] : [])];
const pct = (n: number | null) => (n == null ? "n/a" : `${n}%`);

/**
 * Product Economics Agent (SIMULATED): answers from the shared cost / revenue functions. It always keeps
 * confirmed, invoiced and realised revenue separate and says when cost data is incomplete.
 */
export function answerEconomics(question: string): Answer {
  const q = question.toLowerCase();
  const { rows, sales } = productEconomics();
  const active = rows.filter((r) => r.produced > 0 || r.sold > 0);
  const named = active.find((r) => r.name.toLowerCase().replace(/\(.*\)/, "").split(/\s+/).some((w) => w.length > 3 && q.includes(w.replace(/s$/, ""))));
  const base = { agent: "economics" as const };

  if (named) {
    const comps = Object.entries(named.components).filter(([, v]) => (v ?? 0) > 0).map(([k, v]) => ({ label: COST_LABELS[k as keyof typeof COST_LABELS] ?? k, value: v as number }));
    const top = [...comps].sort((a, b) => b.value - a.value)[0];
    const total = comps.reduce((a, c) => a + c.value, 0) || 1;
    return {
      ...base, intent: "product_economics", title: `${named.name} — cost, revenue and margin`, sources: links(named),
      blocks: [
        { type: "metrics", items: [
          { label: "Cost per " + named.unit, value: named.costPerUnit == null ? "n/a" : inr2(named.costPerUnit), hint: named.incompleteBatches ? `${named.incompleteBatches} batch(es) incomplete — provisional` : "all required costs present", tone: named.incompleteBatches ? "warn" : undefined },
          { label: "Avg selling price", value: named.avgPrice == null ? "n/a" : inr2(named.avgPrice) }, { label: "Gross margin (realised)", value: pct(named.marginPct), tone: named.marginPct != null && named.marginPct < 0 ? "bad" : undefined }, { label: "Gross profit", value: inr(named.grossProfit) }] },
        { type: "bar", title: "Where the cost goes", items: comps.sort((a, b) => b.value - a.value).map((c) => ({ label: c.label, value: c.value, display: `${inr(c.value)} · ${Math.round((c.value / total) * 100)}%` })) },
        { type: "table", columns: ["Revenue stage", "Amount"], rows: [["Confirmed (orders)", inr(named.confirmed)], ["Invoiced", inr(named.invoiced)], ["Realised (cash received)", inr(named.realized)]], caption: "Shown separately — they are never added together." },
        { type: "text", text: `${named.name}: ${kg(named.produced)} (${named.unit}) produced across ${named.batches} batches at ${named.costPerUnit == null ? "unknown" : inr2(named.costPerUnit)}/${named.unit}. The largest cost is ${top?.label.toLowerCase() ?? "n/a"} (${top ? Math.round((top.value / total) * 100) : 0}%). Target price is ${inr2(named.targetPrice)}; ${named.stock ? `${named.stock.toLocaleString("en-IN")} ${named.unit} remain in stock worth ${inr(named.stockValue)} at cost.` : "no stock remains."}` },
      ],
      followUps: ["Which product has the best margin?", "How much revenue is realised vs invoiced?"],
    };
  }

  if (/revenue|invoice|realis|realiz|receivable|outstanding|cash/.test(q)) {
    return { ...base, intent: "revenue", title: "Revenue by stage", sources: [{ label: "Product Economics", href: "/economics" }, { label: "Finance", href: "/finance?tab=receivables" }], blocks: [{ type: "metrics", items: [{ label: "Confirmed", value: inr(sales.confirmed), hint: "orders confirmed or later" }, { label: "Invoiced", value: inr(sales.invoiced) }, { label: "Realised", value: inr(sales.realized), hint: "payments received", tone: "ok" }, { label: "Outstanding", value: inr(sales.outstanding), tone: sales.outstanding > 0 ? "warn" : undefined }] }, { type: "text", text: `Gross profit is ${inr(sales.grossProfit)} on realised revenue (margin ${pct(sales.grossMarginPct)}). Only realised revenue counts towards profit, so uncollected invoices do not flatter the margin.` }], followUps: ["Which product has the best margin?"] };
  }

  if (/incomplete|missing|provisional/.test(q)) {
    const bad = active.filter((r) => r.incompleteBatches > 0);
    return { ...base, intent: "incomplete_cost", title: "Products with incomplete cost data", sources: [{ label: "Product Economics", href: "/economics" }], blocks: bad.length ? [{ type: "table", columns: ["Product", "Incomplete batches", "Cost / unit (provisional)"], rows: bad.map((r) => [r.name, r.incompleteBatches, r.costPerUnit == null ? "n/a" : inr2(r.costPerUnit)]) }, { type: "text", text: "Add the missing labour / electricity costs on the batch page to make these figures final." }] : [{ type: "text", text: "All completed batches have their required cost components recorded." }] };
  }

  const ranked = [...active].filter((r) => r.marginPct != null).sort((a, b) => (b.marginPct ?? 0) - (a.marginPct ?? 0));
  return {
    ...base, intent: "compare_products", title: "Product profitability comparison", sources: links(),
    blocks: [
      { type: "table", columns: ["Product", "Cost / unit", "Avg price", "Realised revenue", "Gross profit", "Margin"], rows: active.map((r) => [r.name, r.costPerUnit == null ? "n/a" : inr2(r.costPerUnit), r.avgPrice == null ? "n/a" : inr2(r.avgPrice), inr(r.realized), inr(r.grossProfit), pct(r.marginPct)]) },
      { type: "text", text: ranked.length ? `${ranked[0].name} has the best realised margin (${pct(ranked[0].marginPct)}); ${ranked.at(-1)!.name} has the lowest (${pct(ranked.at(-1)!.marginPct)}). Margins are computed on realised revenue only.` : "No realised revenue yet, so no margin can be computed." },
    ],
    followUps: ["What is the cost per unit of fuel pellets?", "How much revenue is realised vs invoiced?"],
  };
}
