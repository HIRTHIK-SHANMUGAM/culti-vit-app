"use client";
import Link from "next/link";
import {
  Users, Map, PackageSearch, Truck, Warehouse, Factory, Package, ShoppingCart, BadgeIndianRupee, Wallet, Receipt, TrendingUp, TriangleAlert, BellRing, Landmark, Coins,
  ArrowRight, Sparkles, Activity, CalendarClock, ClipboardList,
} from "lucide-react";
import { Badge, Card, CardBody, CardHeader, DemoTag, InfoTip } from "@/components/ui";
import { Kpi, Timeline, EmptyState } from "@/components/data";
import { Bars, ProportionBar, TrendArea } from "@/components/charts";
import { fmt, cn } from "@/lib/utils";
import { can } from "@/lib/rbac";
import type { dashboardData } from "@/server/queries/metrics";
import { AGENT_META } from "@/lib/agents";

type D = ReturnType<typeof dashboardData>;

const EVENT_TONE: Record<string, "ok" | "warn" | "bad" | "info" | "brand" | "neutral"> = {
  collection_completed: "ok", batch_completed: "ok", buyer_payment: "ok", farmer_payment: "ok", sales_order: "info", order_created: "info", order_status: "info",
  exception_opened: "bad", machine_status: "warn", assignment_delayed: "bad", farmer_registered: "brand", approval_decided: "info", rate_published: "info",
};

export function DashboardView({ data, range, role }: { data: D; range: { key: string; days: number; from: string; to: string }; role: string }) {
  const k = data.kpi;
  const lf = range.days <= 14 ? fmt.dateShort : range.days <= 120 ? (s: string) => `Wk ${fmt.dateShort(s)}` : (s: string) => new Date(s + "-01T00:00:00Z").toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });
  return (
    <div className="space-y-6">
      {/* KPI bands */}
      <section aria-label="Supply KPIs">
        <h2 className="mb-2.5 text-[11.5px] font-medium uppercase tracking-[0.1em] text-ink-3">Supply & field</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Kpi label="Registered farmers" value={k.farmers} icon={<Users />} hint={`${k.activeFarmers} active`} href="/farmers" />
          <Kpi label="Registered land" value={k.landAcres} format="acres" icon={<Map />} hint={`${fmt.acres(k.verifiedAcres)} admin-verified`} href="/land" />
          <Kpi label="Biomass ordered" value={k.ordered} format="t" icon={<PackageSearch />} hint={`${k.openOrders} open orders`} href="/procurement" />
          <Kpi label="Biomass collected" value={k.collected} format="t" icon={<Truck />} hint="Accepted weight" href="/collections" />
          <Kpi label="Raw material in stock" value={k.rawStock} format="t" icon={<Warehouse />} hint={`${fmt.t(k.reserved)} reserved`} href="/inventory" />
          <Kpi label="Machines running" value={k.machinesRunning} icon={<Factory />} hint={`of ${k.machinesTotal} · ${k.shiftsToday} shifts today`} href="/machines" tone={k.machinesRunning < k.machinesTotal ? "warn" : undefined} />
        </div>
      </section>
      <section aria-label="Commercial KPIs">
        <h2 className="mb-2.5 text-[11.5px] font-medium uppercase tracking-[0.1em] text-ink-3">Production, sales & finance</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Kpi label="Finished goods value" value={k.productStockValue} format="inrCompact" icon={<Package />} hint="At production cost" href="/products" />
          <Kpi label="Production cost" value={k.productionCost} format="inrCompact" icon={<Coins />} hint={k.incompleteCostBatches ? <span className="text-warn">{k.incompleteCostBatches} batch(es) incomplete</span> : "All batches costed"} href="/economics" />
          <Kpi label="Confirmed revenue" value={k.confirmed} format="inrCompact" icon={<ShoppingCart />} hint={`${fmt.inrCompact(k.invoiced)} invoiced`} href="/sales" tone="info" />
          <Kpi label="Realized revenue" value={k.realized} format="inrCompact" icon={<BadgeIndianRupee />} hint={`${fmt.inrCompact(k.outstanding)} outstanding`} href="/finance" />
          <Kpi label="Gross profit" value={k.grossProfit} format="inrCompact" icon={<TrendingUp />} hint={k.grossMarginPct == null ? "No realized revenue" : `${fmt.pct(k.grossMarginPct)} gross margin`} href="/economics" tag={<InfoTip content="Realized revenue − cost of goods sold for the realized share. Uses provisional cost where batch costs are incomplete." />} />
          <Kpi label="Farmer payables" value={k.payablesPending} format="inrCompact" icon={<Wallet />} hint={k.overduePayables ? <span className="text-bad">{k.overduePayables} overdue &gt;30 days</span> : "None overdue"} href="/finance?tab=farmers" tone={k.overduePayables ? "warn" : undefined} />
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Procurement vs collection" description="Ordered quantity vs accepted collected weight (kg)" icon={<ClipboardList />} />
              <CardBody><TrendArea data={data.series.procurement} xKey="k" labelFormat={lf} format={(n) => fmt.kg(n)} series={[{ key: "ordered", label: "Ordered" }, { key: "collected", label: "Collected (accepted)" }]} /></CardBody>
            </Card>
            <Card>
              <CardHeader title="Revenue: confirmed vs realized" description="Confirmed sales orders vs buyer payments received" icon={<Receipt />} />
              <CardBody><Bars data={data.series.revenue} xKey="k" labelFormat={lf} format={(n) => fmt.inr(n)} series={[{ key: "confirmed", label: "Confirmed", color: "#257de0" }, { key: "realized", label: "Realized", color: "#0f9f6e" }]} /></CardBody>
            </Card>
            <Card>
              <CardHeader title="Production output by product" description="Completed batch output in product units" icon={<Factory />} />
              <CardBody>{data.series.productKeys.length ? <Bars data={data.series.production as Record<string, unknown>[]} xKey="k" stacked labelFormat={lf} series={data.series.productKeys} /> : <EmptyState title="No completed batches in range" />}</CardBody>
            </Card>
            <Card>
              <CardHeader title="Raw material inventory level" description="Available + reserved stock reconstructed from movements (kg)" icon={<Warehouse />} />
              <CardBody><TrendArea data={data.series.inventory} xKey="k" labelFormat={lf} format={(n) => fmt.kg(n)} series={[{ key: "stock", label: "Raw stock", color: "#6a4ce2" }]} /></CardBody>
            </Card>
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader title="Machine utilisation" description="Batch hours ÷ 16 h/day available" icon={<Activity />} />
              <CardBody className="space-y-3">
                {data.series.utilisation.map((m) => (
                  <div key={m.name}>
                    <div className="mb-1 flex justify-between text-[12px]"><span className="text-ink-2">{m.name}</span><span className="num text-ink">{fmt.pct(m.utilisation, 0)} <span className="text-ink-3">· {fmt.num(m.hours, 1)} h</span></span></div>
                    <div className="h-2 overflow-hidden rounded-full bg-sunken"><div className="h-full rounded-full bg-emerald" style={{ width: `${m.utilisation}%` }} /></div>
                  </div>
                ))}
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Production cost breakdown" description="All completed batches in range" icon={<Coins />} />
              <CardBody>{data.series.costs.length ? <ProportionBar single items={data.series.costs.map((c) => ({ label: c.label, value: c.value }))} format={(n) => fmt.inrCompact(n)} /> : <EmptyState title="No costs in range" />}</CardBody>
            </Card>
            <Card>
              <CardHeader title="Farmer supply by village" description="Accepted kg collected" icon={<Map />} />
              <CardBody>{data.series.village.length ? <Bars data={data.series.village} xKey="name" layout="vertical" height={200} format={(n) => fmt.kg(n)} series={[{ key: "kg", label: "Collected" }]} xLabel="Village" /> : <EmptyState title="No collections in range" />}</CardBody>
            </Card>
          </div>
          <Card>
            <CardHeader title="Product profitability" description="Realized revenue vs realized cost of goods sold, by product" icon={<TrendingUp />} action={<Link href="/economics" className="text-[12px] font-medium text-emerald-strong hover:underline">Product economics →</Link>} />
            <CardBody>
              {data.series.profitability.length ? (
                <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
                  <Bars data={data.series.profitability} xKey="name" format={(n) => fmt.inr(n)} series={[{ key: "revenue", label: "Realized revenue", color: "#257de0" }, { key: "cogs", label: "COGS (realized share)", color: "#f47230" }]} xLabel="Product" />
                  <div className="space-y-2">
                    {data.series.profitability.map((p) => (
                      <div key={p.name} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-[12.5px]">
                        <span className="text-ink-2">{p.name}</span>
                        <Badge tone={p.margin == null ? "neutral" : p.margin >= 25 ? "ok" : p.margin >= 10 ? "warn" : "bad"}>{p.margin == null ? "—" : `${fmt.pct(p.margin)} margin`}</Badge>
                      </div>
                    ))}
                  </div>
                </div>
              ) : <EmptyState title="No realized revenue in this period" description="Choose a longer range to see product profitability." />}
            </CardBody>
          </Card>
        </div>

        {/* Right rail */}
        <aside className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Alerts" description="Requires attention" icon={<TriangleAlert />} action={<Badge tone={data.alerts.length ? "bad" : "ok"}>{data.alerts.length}</Badge>} />
            <div className="max-h-[420px] divide-y divide-line overflow-y-auto scrollbar-thin border-t border-line">
              {data.alerts.length === 0 && <div className="p-5 text-[12.5px] text-ink-3">No alerts. Operations are within configured thresholds.</div>}
              {data.alerts.map((a) => (
                <Link key={a.id} href={a.href} className="group flex gap-3 px-5 py-3 hover:bg-surface-2">
                  <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", a.tone === "bad" ? "bg-bad" : "bg-warn")} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-medium leading-snug text-ink">{a.title}</div>
                    <div className="mt-0.5 line-clamp-2 text-[11.5px] text-ink-3">{a.kind} · {a.detail}</div>
                  </div>
                  <ArrowRight className="mt-1 size-3.5 shrink-0 text-ink-3 opacity-0 transition group-hover:opacity-100" />
                </Link>
              ))}
            </div>
          </Card>
          {can(role, "approvals:view") && (
            <Card>
              <CardHeader title="Pending approvals" icon={<BellRing />} action={<Link href="/approvals" className="text-[12px] font-medium text-emerald-strong hover:underline">Open center</Link>} />
              <div className="divide-y divide-line border-t border-line">
                {data.pendingApprovals.length === 0 && <div className="p-5 text-[12.5px] text-ink-3">Nothing waiting for a decision.</div>}
                {data.pendingApprovals.map((a) => (
                  <Link key={a.id} href={`/approvals?id=${a.id}`} className="block px-5 py-3 hover:bg-surface-2">
                    <div className="flex items-center gap-2">{a.requestedByType === "agent" && <DemoTag kind="SIMULATED AI" />}<span className="font-mono text-[11px] text-ink-3">{a.id}</span></div>
                    <div className="mt-1 text-[12.5px] font-medium leading-snug">{a.title}</div>
                    <div className="mt-0.5 text-[11.5px] text-ink-3">{a.requestedBy} · {fmt.ago(a.createdAt)}</div>
                  </Link>
                ))}
              </div>
            </Card>
          )}
          <Card>
            <CardHeader title="AI agent activity" icon={<Sparkles />} action={<DemoTag kind="SIMULATED AI" />} />
            <CardBody className="space-y-2.5">
              {data.agentActs.map((a) => {
                const m = AGENT_META[a.agentKey];
                return (
                  <Link key={a.id} href={`/agents/${a.agentKey}`} className="flex items-start gap-2.5 rounded-lg p-1.5 hover:bg-surface-2">
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-forest-900 text-[11px] font-semibold text-emerald-300">{m?.initials ?? "AI"}</span>
                    <div className="min-w-0">
                      <div className="truncate text-[12.5px] font-medium">{m?.name ?? a.agentKey}</div>
                      <div className="line-clamp-1 text-[11.5px] text-ink-3">{a.task}</div>
                    </div>
                  </Link>
                );
              })}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Activity feed" icon={<CalendarClock />} />
            <CardBody>
              <Timeline items={data.events.map((e) => ({ id: e.id, title: e.link ? <Link href={e.link} className="hover:text-emerald-strong hover:underline">{e.title}</Link> : e.title, meta: `${fmt.ago(e.at)}${e.detail ? ` · ${e.detail}` : ""}`, tone: EVENT_TONE[e.type] ?? "neutral" }))} />
            </CardBody>
          </Card>
          <Card className="bg-forest-900 text-white">
            <CardBody className="py-4">
              <div className="flex items-center gap-2 text-[12px] text-emerald-300"><Landmark className="size-3.5" /> Traceability</div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-white/75">Every sale traces back through product lot → batch → raw lots → collection → farmer. Mixed-batch attribution uses a proportional estimate.</p>
              <Link href="/products" className="mt-3 inline-flex items-center gap-1 text-[12.5px] font-medium text-emerald-300 hover:underline">Explore a product lot <ArrowRight className="size-3.5" /></Link>
            </CardBody>
          </Card>
        </aside>
      </div>
    </div>
  );
}
