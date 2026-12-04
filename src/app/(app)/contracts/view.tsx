"use client";
import * as React from "react";
import Link from "next/link";
import { FileSignature, Plus, Tags, Calculator, History, TrendingUp, TrendingDown, Minus, Send } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { DataTable, IdCell, Kpi, PageHeader, SimNote, StatusBadge } from "@/components/data";
import { ConfirmButton, FormDialog } from "@/components/forms";
import { TrendLine } from "@/components/charts";
import { useTabParam } from "@/components/data/range-filter";
import { ContractSchema, RateChangeSchema, RateSchema } from "@/lib/schemas";
import { addDays, fmt, todayISO, cn } from "@/lib/utils";
import type * as S from "@/db/schema";
import type { PriceSuggestion } from "@/server/queries/pricing";
import { changeContractRateAction, createContractAction, proposePriceChangeAction, publishRateAction, setContractStatusAction } from "@/server/actions/ops";

type Contract = typeof S.supplierContracts.$inferSelect & { farmerName: string; material: string };
type Rate = typeof S.priceRates.$inferSelect & { material: string };
type Hist = typeof S.priceHistory.$inferSelect & { label: string };

export function ContractsView({ contracts, rates, history, suggestions, materials, farmers, newFor, focus, perms }: {
  contracts: Contract[]; rates: Rate[]; history: Hist[]; suggestions: PriceSuggestion[]; materials: { value: string; label: string }[]; farmers: { value: string; label: string }[];
  newFor?: string; focus?: string; perms: { write: boolean; price: boolean };
}) {
  const [tab, setTab] = useTabParam("contracts");
  const [openNew, setOpenNew] = React.useState(!!newFor);
  const today = todayISO();
  const active = contracts.filter((c) => c.status === "active");
  const expiring = active.filter((c) => c.expiryDate <= addDays(today, 30));
  const rateHistory = React.useMemo(() => {
    const byDate = new Map<string, Record<string, number | string>>();
    for (const r of [...rates].sort((a, b) => (a.effectiveDate < b.effectiveDate ? -1 : 1))) {
      const row = byDate.get(r.effectiveDate) ?? { d: r.effectiveDate };
      row[r.materialTypeId] = r.approvedRate; byDate.set(r.effectiveDate, row);
    }
    const out: Record<string, number | string>[] = []; let last: Record<string, number | string> = {};
    for (const [, row] of [...byDate.entries()].sort()) { last = { ...last, ...row }; out.push(last); }
    return out;
  }, [rates]);
  const usedMats = materials.filter((m) => rates.some((r) => r.materialTypeId === m.value));

  return (
    <>
      <PageHeader title="Contracts & Pricing" description="Supplier contracts, official purchase rates and transparent rule-based price suggestions. Rate changes are always approved and recorded in price history."
        actions={perms.write && (
          <FormDialog open={openNew} onOpenChange={setOpenNew} title="New supplier contract" schema={ContractSchema} action={createContractAction} trigger={<Button><Plus /> New contract</Button>}
            defaults={{ farmerId: newFor ?? "", effectiveDate: today, expiryDate: addDays(today, 365) }}
            fields={[
              { name: "farmerId", label: "Farmer", type: "select", options: farmers, required: true, span: 2 }, { name: "materialTypeId", label: "Material", type: "select", options: materials, required: true },
              { name: "baseRate", label: "Base rate (₹/kg)", type: "number", step: "0.01", required: true }, { name: "effectiveDate", label: "Effective", type: "date", required: true }, { name: "expiryDate", label: "Expires", type: "date", required: true },
              { name: "minQtyKg", label: "Min. quantity (kg)", type: "number" }, { name: "maxQtyKg", label: "Max. quantity (kg)", type: "number" },
              { name: "moisturePenalty", label: "Moisture penalty (₹/kg above 15%)", type: "number", step: "0.01" }, { name: "terms", label: "Terms", type: "textarea" },
            ]} />
        )} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Active contracts" value={active.length} icon={<FileSignature />} />
        <Kpi label="Expiring in 30 days" value={expiring.length} icon={<History />} tone="warn" />
        <Kpi label="Official rates" value={rates.filter((r) => r.status === "active").length} icon={<Tags />} hint="Active materials" />
        <Kpi label="Suggested changes" value={suggestions.filter((s) => s.significant).length} icon={<Calculator />} tone="info" hint="Rule-based, need approval" />
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="contracts" count={contracts.length}>Contracts</TabsTrigger>
          <TabsTrigger value="pricing">Official rates</TabsTrigger>
          <TabsTrigger value="suggestions" count={suggestions.filter((s) => s.significant).length}>Price suggestions</TabsTrigger>
          <TabsTrigger value="history" count={history.length}>Price history</TabsTrigger>
        </TabsList>
        <TabsContent value="contracts">
          <DataTable rows={contracts} rowKey={(r) => r.id} exportName="contracts" initialSort={focus ? undefined : { key: "effectiveDate", dir: "desc" }} searchKeys={["id", "farmerName", "material"]}
            filters={[{ key: "st", label: "Status", options: ["active", "draft", "expired", "terminated"].map((v) => ({ value: v, label: fmt.label(v) })), get: (r) => r.status }, { key: "m", label: "Material", options: materials, get: (r) => r.materialTypeId }]}
            columns={[
              { key: "id", header: "Contract", cell: (r) => <span className={cn(r.id === focus && "rounded bg-emerald-soft px-1")}><IdCell id={r.id} /></span> },
              { key: "farmerName", header: "Farmer", cell: (r) => <Link href={`/farmers/${r.farmerId}?tab=contracts`} className="font-medium text-ink hover:underline">{r.farmerName}</Link> },
              { key: "material", header: "Material" }, { key: "baseRate", header: "Base rate", align: "right", cell: (r) => `₹${r.baseRate.toFixed(2)}/kg` },
              { key: "qty", header: "Quantity band", value: (r) => `${r.minQtyKg ?? 0}-${r.maxQtyKg ?? ""}`, cell: (r) => `${fmt.t(r.minQtyKg ?? 0)} – ${r.maxQtyKg ? fmt.t(r.maxQtyKg) : "∞"}`, hideOnMobile: true },
              { key: "qa", header: "Quality adj.", hideOnMobile: true, value: (r) => (r.qualityAdjustments ?? []).map((q) => `${q.parameter} ${q.condition}: ${q.adjustmentPerKg}`).join("; "), cell: (r) => (r.qualityAdjustments ?? []).map((q) => <div key={q.parameter} className="text-[11.5px]">{q.parameter} {q.condition}: ₹{q.adjustmentPerKg}/kg</div>) },
              { key: "effectiveDate", header: "Effective", cell: (r) => fmt.date(r.effectiveDate) },
              { key: "expiryDate", header: "Expires", cell: (r) => <span className={r.status === "active" && r.expiryDate <= addDays(today, 30) ? "font-medium text-warn" : ""}>{fmt.date(r.expiryDate)}</span> },
              { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
              { key: "act", header: "", sortable: false, csv: false, cell: (r) => r.status === "active" && (perms.price || perms.write) ? (
                <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                  {perms.price && <FormDialog size="sm" title={`Change rate — ${r.id}`} description="The change is recorded in price history with your name and reason." schema={RateChangeSchema} action={changeContractRateAction} trigger={<Button size="sm" variant="ghost">Change rate</Button>}
                    defaults={{ contractId: r.id, newRate: r.baseRate }} fields={[{ name: "newRate", label: "New rate (₹/kg)", type: "number", step: "0.01", required: true, hint: `Current ₹${r.baseRate.toFixed(2)}` }, { name: "reason", label: "Reason", type: "textarea", required: true }]} />}
                  {perms.write && <ConfirmButton variant="ghost" danger title={`Terminate ${r.id}?`} action={setContractStatusAction} input={{ id: r.id, status: "terminated" }}>Terminate</ConfirmButton>}
                </div>
              ) : null },
            ]} />
        </TabsContent>
        <TabsContent value="pricing">
          <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
            <Card>
              <CardHeader title="Active official rates" description="Approved purchase price per kg" icon={<Tags />}
                action={perms.price && <FormDialog title="Publish official rate" description="Supersedes the current rate for the material and region. Recorded in price history." schema={RateSchema} action={publishRateAction} trigger={<Button size="sm"><Plus /> Publish rate</Button>}
                  defaults={{ region: "All regions", qualityAdj: 0, transportAdj: 0, effectiveDate: today }}
                  fields={[{ name: "materialTypeId", label: "Material", type: "select", options: materials, required: true }, { name: "baseRate", label: "Base rate (₹/kg)", type: "number", step: "0.01", required: true }, { name: "qualityAdj", label: "Quality adjustment (₹/kg)", type: "number", step: "0.01" }, { name: "transportAdj", label: "Transport adjustment (₹/kg)", type: "number", step: "0.01" }, { name: "effectiveDate", label: "Effective", type: "date", required: true }, { name: "reason", label: "Reason", type: "textarea", required: true }]} />} />
              <DataTable rows={rates.filter((r) => r.status === "active")} rowKey={(r) => r.id} compact columns={[
                { key: "material", header: "Material", cell: (r) => <span className="font-medium text-ink">{r.material}</span> }, { key: "region", header: "Region" },
                { key: "baseRate", header: "Base", align: "right", cell: (r) => `₹${r.baseRate.toFixed(2)}` }, { key: "qualityAdj", header: "Quality", align: "right", cell: (r) => `₹${r.qualityAdj.toFixed(2)}` }, { key: "transportAdj", header: "Transport", align: "right", cell: (r) => `₹${r.transportAdj.toFixed(2)}` },
                { key: "approvedRate", header: "Approved", align: "right", cell: (r) => <b className="text-ink">₹{r.approvedRate.toFixed(2)}</b> }, { key: "effectiveDate", header: "Since", cell: (r) => fmt.date(r.effectiveDate) }, { key: "approvedBy", header: "Approved by", hideOnMobile: true, value: (r) => r.approvedBy ?? "—" },
              ]} />
            </Card>
            <Card>
              <CardHeader title="Official rate trend" description="Approved ₹/kg over time, step changes" icon={<TrendingUp />} />
              <CardBody><TrendLine data={rateHistory} xKey="d" labelFormat={fmt.dateShort} format={(n) => `₹${n.toFixed(2)}`} series={usedMats.map((m) => ({ key: m.value, label: m.label }))} xLabel="Effective date" /></CardBody>
            </Card>
          </div>
        </TabsContent>
        <TabsContent value="suggestions">
          <div className="mb-4"><SimNote kind="RULE-BASED">Suggestions use a transparent formula (historical average, supply ÷ demand, moisture, transport) capped at ±10%. They are not predictions and never change prices without an approved decision.</SimNote></div>
          <div className="grid gap-4 lg:grid-cols-2">
            {suggestions.map((sg) => (
              <Card key={sg.materialTypeId}>
                <CardHeader title={sg.material} description={`${sg.samples} purchases in 90 days · supply ${fmt.t(sg.supplyKg)} vs open demand ${fmt.t(sg.demandKg)} · moisture ${fmt.pct(sg.avgMoisture)}`}
                  action={<Badge tone={sg.changePct > 0 ? "warn" : sg.changePct < 0 ? "info" : "neutral"}>{sg.changePct > 0 ? <TrendingUp className="size-3" /> : sg.changePct < 0 ? <TrendingDown className="size-3" /> : <Minus className="size-3" />}{sg.changePct > 0 ? "+" : ""}{fmt.pct(sg.changePct)}</Badge>} />
                <CardBody>
                  <table className="w-full text-[12.5px]"><tbody>
                    {sg.steps.map((st) => <tr key={st.label} className="border-b border-line/70"><td className="py-1.5 text-ink-2">{st.label}</td><td className="num py-1.5 text-right">{st === sg.steps[0] ? "" : st.value < 0 ? "−" : "+"}₹{Math.abs(st.value).toFixed(2)}</td></tr>)}
                    <tr><td className="pt-2 font-semibold">Suggested rate</td><td className="num pt-2 text-right font-semibold">₹{sg.suggested.toFixed(2)}/kg</td></tr>
                    <tr><td className="text-ink-3">Current official rate</td><td className="num text-right text-ink-3">₹{sg.currentRate.toFixed(2)}/kg</td></tr>
                  </tbody></table>
                  {perms.write && sg.significant && (
                    <div className="mt-3 flex justify-end">
                      <ConfirmButton title={`Send ${sg.material} price suggestion for approval?`} description={`₹${sg.currentRate.toFixed(2)} → ₹${sg.suggested.toFixed(2)}/kg. The rate only changes once an approver approves it.`} action={proposePriceChangeAction} requireReason reasonLabel="Justification"
                        input={{ materialTypeId: sg.materialTypeId, material: sg.material, currentRate: sg.currentRate, suggested: sg.suggested, steps: sg.steps }} icon={<Send className="size-3.5" />}>Request approval</ConfirmButton>
                    </div>
                  )}
                </CardBody>
              </Card>
            ))}
          </div>
        </TabsContent>
        <TabsContent value="history">
          <DataTable rows={history} rowKey={(r) => r.id} exportName="price-history" columns={[
            { key: "changedAt", header: "When", cell: (r) => fmt.dateTime(r.changedAt) }, { key: "label", header: "Item" }, { key: "field", header: "Field", value: (r) => fmt.label(r.field.replace(/([A-Z])/g, "_$1").toLowerCase()) },
            { key: "oldValue", header: "Old", align: "right", cell: (r) => r.oldValue == null ? "—" : `₹${r.oldValue.toFixed(2)}` }, { key: "newValue", header: "New", align: "right", cell: (r) => r.newValue == null ? "—" : `₹${r.newValue.toFixed(2)}` },
            { key: "chg", header: "Change", align: "right", value: (r) => (r.oldValue && r.newValue ? ((r.newValue - r.oldValue) / r.oldValue) * 100 : 0), cell: (r) => r.oldValue && r.newValue ? <span className={r.newValue > r.oldValue ? "text-warn" : "text-info"}>{fmt.pct(((r.newValue - r.oldValue) / r.oldValue) * 100)}</span> : "—" },
            { key: "reason", header: "Reason", cell: (r) => <span className="line-clamp-2 max-w-72">{r.reason ?? "—"}</span> }, { key: "approvedBy", header: "Approved by" },
          ]} />
        </TabsContent>
      </Tabs>
    </>
  );
}
