"use client";
/**
 * Chart wrappers on Recharts. Palette validated for colour-vision deficiency (see README → Design).
 * Rules: fixed categorical order, one y-axis, thin marks, tooltips on every chart,
 * legend whenever there are ≥2 series, recessive grid, and a table view for accessibility.
 */
import * as React from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine,
} from "recharts";
import { Table2, ChartColumn } from "lucide-react";
import { cn } from "@/lib/utils";

export const SERIES = ["#0f9f6e", "#257de0", "#f47230", "#6a4ce2", "#f2a600", "#ee7fac"] as const;
const AXIS = { stroke: "#9aa59f", fontSize: 11, tickLine: false, axisLine: false } as const;

export type SeriesDef = { key: string; label: string; color?: string };

function ChartTooltip({ active, payload, label, format, labelFormat }: { active?: boolean; payload?: { name: string; value: number; color: string; dataKey: string }[]; label?: string; format?: (n: number) => string; labelFormat?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-36 rounded-lg border border-line bg-surface/95 px-3 py-2 text-[12px] shadow-[var(--shadow-pop)] backdrop-blur">
      <div className="mb-1 font-medium text-ink">{labelFormat ? labelFormat(String(label)) : label}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center justify-between gap-4 text-ink-2">
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: p.color }} />{p.name}</span>
          <span className="num font-medium text-ink">{format ? format(p.value) : p.value?.toLocaleString("en-IN")}</span>
        </div>
      ))}
    </div>
  );
}

function LegendRow({ series }: { series: SeriesDef[] }) {
  if (series.length < 2) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 pt-2 text-[11.5px] text-ink-2">
      {series.map((s, i) => (
        <span key={s.key} className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: s.color ?? SERIES[i] }} />{s.label}</span>
      ))}
    </div>
  );
}

/** Toggle between chart and data table (accessibility requirement). */
export function ChartFrame({ data, series, xKey, xLabel = "Period", format, children, height = 240, labelFormat }: { data: Record<string, unknown>[]; series: SeriesDef[]; xKey: string; xLabel?: string; format?: (n: number) => string; children: React.ReactNode; height?: number; labelFormat?: (l: string) => string }) {
  const [table, setTable] = React.useState(false);
  return (
    <div className="relative">
      <button onClick={() => setTable((t) => !t)} className="absolute -top-10 right-0 z-10 grid size-7 place-items-center rounded-md text-ink-3 hover:bg-sunken hover:text-ink" aria-label={table ? "Show chart" : "Show data table"} title={table ? "Show chart" : "Show data table"}>
        {table ? <ChartColumn className="size-3.5" /> : <Table2 className="size-3.5" />}
      </button>
      {table ? (
        <div className="scrollbar-thin overflow-auto rounded-lg border border-line" style={{ maxHeight: height + 30 }}>
          <table className="w-full text-[12px]">
            <thead className="sticky top-0 bg-surface-2"><tr><th className="px-3 py-1.5 text-left font-medium text-ink-3">{xLabel}</th>{series.map((s) => <th key={s.key} className="px-3 py-1.5 text-right font-medium text-ink-3">{s.label}</th>)}</tr></thead>
            <tbody>{data.map((d, i) => <tr key={i} className="border-t border-line/70"><td className="px-3 py-1.5">{labelFormat ? labelFormat(String(d[xKey])) : String(d[xKey])}</td>{series.map((s) => <td key={s.key} className="num px-3 py-1.5 text-right">{format ? format(Number(d[s.key] ?? 0)) : Number(d[s.key] ?? 0).toLocaleString("en-IN")}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : (
        <>
          <div style={{ height }}>{children}</div>
          <LegendRow series={series} />
        </>
      )}
    </div>
  );
}

const compact = (n: number) => (Math.abs(n) >= 1e7 ? `${(n / 1e7).toFixed(1)}Cr` : Math.abs(n) >= 1e5 ? `${(n / 1e5).toFixed(1)}L` : Math.abs(n) >= 1e3 ? `${(n / 1e3).toFixed(0)}k` : String(Math.round(n)));

export function TrendArea({ data, xKey, series, format, height, stacked, labelFormat, xLabel }: { data: Record<string, unknown>[]; xKey: string; series: SeriesDef[]; format?: (n: number) => string; height?: number; stacked?: boolean; labelFormat?: (l: string) => string; xLabel?: string }) {
  const id = React.useId().replace(/:/g, "");
  return (
    <ChartFrame data={data} series={series} xKey={xKey} format={format} height={height} labelFormat={labelFormat} xLabel={xLabel}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
          <defs>
            {series.map((s, i) => (
              <linearGradient key={s.key} id={`g${id}${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color ?? SERIES[i]} stopOpacity={0.22} />
                <stop offset="100%" stopColor={s.color ?? SERIES[i]} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey={xKey} {...AXIS} tickFormatter={labelFormat} minTickGap={24} />
          <YAxis {...AXIS} tickFormatter={compact} width={48} />
          <Tooltip content={<ChartTooltip format={format} labelFormat={labelFormat} />} cursor={{ stroke: "#9aa59f", strokeDasharray: "3 3" }} />
          {series.map((s, i) => (
            <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stackId={stacked ? "a" : undefined} stroke={s.color ?? SERIES[i]} strokeWidth={2} fill={`url(#g${id}${i})`} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

export function TrendLine({ data, xKey, series, format, height, labelFormat, refLines, xLabel }: { data: Record<string, unknown>[]; xKey: string; series: SeriesDef[]; format?: (n: number) => string; height?: number; labelFormat?: (l: string) => string; refLines?: { y: number; label: string }[]; xLabel?: string }) {
  return (
    <ChartFrame data={data} series={series} xKey={xKey} format={format} height={height} labelFormat={labelFormat} xLabel={xLabel}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey={xKey} {...AXIS} tickFormatter={labelFormat} minTickGap={24} />
          <YAxis {...AXIS} tickFormatter={compact} width={48} domain={["auto", "auto"]} />
          <Tooltip content={<ChartTooltip format={format} labelFormat={labelFormat} />} cursor={{ stroke: "#9aa59f", strokeDasharray: "3 3" }} />
          {refLines?.map((r) => <ReferenceLine key={r.label} y={r.y} stroke="#c2312d" strokeDasharray="4 4" label={{ value: r.label, position: "insideTopRight", fontSize: 10, fill: "#c2312d" }} />)}
          {series.map((s, i) => (
            <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color ?? SERIES[i]} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

export function Bars({ data, xKey, series, format, height, stacked, layout = "horizontal", labelFormat, colorBy, xLabel }: { data: Record<string, unknown>[]; xKey: string; series: SeriesDef[]; format?: (n: number) => string; height?: number; stacked?: boolean; layout?: "horizontal" | "vertical"; labelFormat?: (l: string) => string; colorBy?: (row: Record<string, unknown>) => string; xLabel?: string }) {
  const vertical = layout === "vertical";
  return (
    <ChartFrame data={data} series={series} xKey={xKey} format={format} height={height} labelFormat={labelFormat} xLabel={xLabel}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout={layout} margin={{ top: 8, right: 8, left: vertical ? 4 : -8, bottom: 0 }} barCategoryGap="28%" barGap={2}>
          <CartesianGrid vertical={vertical} horizontal={!vertical} stroke="var(--grid)" />
          {vertical ? (
            <>
              <XAxis type="number" {...AXIS} tickFormatter={compact} />
              <YAxis type="category" dataKey={xKey} {...AXIS} width={120} tickFormatter={labelFormat} />
            </>
          ) : (
            <>
              <XAxis dataKey={xKey} {...AXIS} tickFormatter={labelFormat} minTickGap={8} />
              <YAxis {...AXIS} tickFormatter={compact} width={48} />
            </>
          )}
          <Tooltip content={<ChartTooltip format={format} labelFormat={labelFormat} />} cursor={{ fill: "rgb(15 159 110 / 0.06)" }} />
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} stackId={stacked ? "a" : undefined} fill={s.color ?? SERIES[i]} radius={stacked ? (i === series.length - 1 ? (vertical ? [0, 4, 4, 0] : [4, 4, 0, 0]) : 0) : vertical ? [0, 4, 4, 0] : [4, 4, 0, 0]} maxBarSize={36} stroke="var(--surface)" strokeWidth={stacked ? 1 : 0}>
              {colorBy && data.map((d, j) => <Cell key={j} fill={colorBy(d)} />)}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/** Horizontal proportion bar (replaces pie charts): segments with labels + table-like legend. */
export function ProportionBar({ items, format, single }: { items: { label: string; value: number; color?: string }[]; format?: (n: number) => string; single?: boolean }) {
  const total = items.reduce((a, b) => a + b.value, 0) || 1;
  return (
    <div>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full">
        {items.map((it, i) => <div key={it.label} title={`${it.label}: ${format ? format(it.value) : it.value}`} style={{ width: `${(it.value / total) * 100}%`, background: it.color ?? SERIES[i % SERIES.length] }} className="first:rounded-l-full last:rounded-r-full" />)}
      </div>
      <div className={cn("mt-3 grid grid-cols-1 gap-1.5", !single && "sm:grid-cols-2")}>
        {items.map((it, i) => (
          <div key={it.label} className="flex items-center justify-between gap-2 text-[12px]">
            <span className="flex min-w-0 items-center gap-1.5 text-ink-2"><span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: it.color ?? SERIES[i % SERIES.length] }} /><span className="truncate">{it.label}</span></span>
            <span className="num shrink-0 text-ink">{format ? format(it.value) : it.value} <span className="text-ink-3">· {((it.value / total) * 100).toFixed(0)}%</span></span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Tiny inline sparkline for table cells / KPI cards. */
export function Sparkline({ values, color = SERIES[0], className, height = 28 }: { values: number[]; color?: string; className?: string; height?: number }) {
  if (values.length < 2) return null;
  const min = Math.min(...values), max = Math.max(...values);
  const w = 100, h = height;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 2 - ((v - min) / (max - min || 1)) * (h - 4)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cn("w-full", className)} style={{ height }} aria-hidden>
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.75} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
