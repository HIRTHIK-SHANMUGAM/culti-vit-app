"use client";
import { Download } from "lucide-react";
import { Button, Card, CardBody, CardHeader, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { EmptyState } from "@/components/data";
import { useTabParam } from "@/components/data/range-filter";
import { Bars, ProportionBar, TrendArea } from "@/components/charts";
import { fmt } from "@/lib/utils";
import type { dashboardData } from "@/server/queries/metrics";

type Series = ReturnType<typeof dashboardData>["series"];

function csv(name: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const body = [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type: "text/csv;charset=utf-8" }));
  a.download = `fibreflow-${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}
const Export = ({ name, rows }: { name: string; rows: Record<string, unknown>[] }) => <Button size="sm" variant="secondary" onClick={() => csv(name, rows)} disabled={!rows.length}><Download /> CSV</Button>;

export function AnalyticsView({ series, days }: { series: Series; days: number }) {
  const [tab, setTab] = useTabParam("procurement");
  const lf = days <= 14 ? fmt.dateShort : days <= 120 ? (s: string) => `Wk ${fmt.dateShort(s)}` : (s: string) => new Date(s + "-01T00:00:00Z").toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList><TabsTrigger value="procurement">Procurement</TabsTrigger><TabsTrigger value="production">Production</TabsTrigger><TabsTrigger value="sales">Sales & margin</TabsTrigger><TabsTrigger value="costs">Costs</TabsTrigger></TabsList>
      <TabsContent value="procurement"><div className="grid gap-5 xl:grid-cols-2">
        <Card><CardHeader title="Ordered vs collected" description="Required quantity vs accepted quantity" action={<Export name="procurement" rows={series.procurement} />} /><CardBody><TrendArea data={series.procurement} xKey="k" labelFormat={lf} format={fmt.kg} series={[{ key: "ordered", label: "Ordered" }, { key: "collected", label: "Collected (accepted)" }]} /></CardBody></Card>
        <Card><CardHeader title="Supply by village" action={<Export name="supply-by-village" rows={series.village} />} /><CardBody>{series.village.length ? <Bars data={series.village.slice(0, 10)} xKey="name" layout="vertical" height={280} format={fmt.kg} series={[{ key: "kg", label: "Accepted kg" }]} /> : <EmptyState title="No collections in range" />}</CardBody></Card>
        <Card><CardHeader title="Raw stock trend" action={<Export name="raw-stock" rows={series.inventory} />} /><CardBody><TrendArea data={series.inventory} xKey="k" labelFormat={lf} format={fmt.kg} series={[{ key: "stock", label: "Raw stock", color: "#6a4ce2" }]} /></CardBody></Card>
        <Card><CardHeader title="Stock by material" action={<Export name="stock-by-material" rows={series.materials} />} /><CardBody><ProportionBar items={series.materials.map((m) => ({ label: m.name, value: m.kg }))} format={fmt.kg} /></CardBody></Card>
      </div></TabsContent>
      <TabsContent value="production"><div className="grid gap-5 xl:grid-cols-2">
        <Card><CardHeader title="Output by product" action={<Export name="production-output" rows={series.production as Record<string, unknown>[]} />} /><CardBody>{series.productKeys.length ? <Bars data={series.production as Record<string, unknown>[]} xKey="k" stacked labelFormat={lf} series={series.productKeys} /> : <EmptyState title="No completed batches in range" />}</CardBody></Card>
        <Card><CardHeader title="Machine utilisation" description="Batch hours ÷ 16 available hours/day" action={<Export name="machine-utilisation" rows={series.utilisation} />} /><CardBody><Bars data={series.utilisation} xKey="name" layout="vertical" height={280} format={(n) => `${n}%`} series={[{ key: "utilisation", label: "Utilisation %" }]} /></CardBody></Card>
      </div></TabsContent>
      <TabsContent value="sales"><div className="grid gap-5 xl:grid-cols-2">
        <Card><CardHeader title="Confirmed vs realised revenue" action={<Export name="revenue" rows={series.revenue} />} /><CardBody><Bars data={series.revenue} xKey="k" labelFormat={lf} format={fmt.inr} series={[{ key: "confirmed", label: "Confirmed", color: "#257de0" }, { key: "realized", label: "Realised", color: "#0f9f6e" }]} /></CardBody></Card>
        <Card><CardHeader title="Revenue vs COGS by product" description="Realised revenue only" action={<Export name="profitability" rows={series.profitability} />} /><CardBody>{series.profitability.length ? <Bars data={series.profitability} xKey="name" format={fmt.inr} series={[{ key: "revenue", label: "Realised revenue" }, { key: "cogs", label: "COGS", color: "#f47230" }]} /> : <EmptyState title="No realised revenue in range" />}</CardBody></Card>
      </div></TabsContent>
      <TabsContent value="costs"><Card><CardHeader title="Production cost composition" description="All batches completed in range" action={<Export name="cost-composition" rows={series.costs} />} /><CardBody>{series.costs.length ? <ProportionBar items={series.costs} format={fmt.inr} /> : <EmptyState title="No completed batches in range" />}</CardBody></Card></TabsContent>
    </Tabs>
  );
}
