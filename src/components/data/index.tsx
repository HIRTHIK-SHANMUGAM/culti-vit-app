"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useInView, useMotionValue, useSpring } from "motion/react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Download, Search, SlidersHorizontal, Inbox, X } from "lucide-react";
import { Badge, Button, Card, NativeSelect, Input, InfoTip, DemoTag, type Tone } from "@/components/ui";
import { statusMeta } from "@/lib/status";
import { cn, downloadCSV, toCSV } from "@/lib/utils";

// ───────────────────────── Page header ─────────────────────────
export function PageHeader({ title, description, actions, tags, eyebrow }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; tags?: React.ReactNode; eyebrow?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1.5 flex items-center gap-2 text-[11.5px] font-medium uppercase tracking-[0.12em] text-ink-3">{eyebrow}</div>}
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">{title}</h1>
          {tags}
        </div>
        {description && <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-ink-3">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

// ───────────────────────── Status ─────────────────────────
export function StatusBadge({ status, className }: { status: string | null | undefined; className?: string }) {
  const m = statusMeta(status);
  return <Badge tone={m.tone} dot className={className}>{m.label}</Badge>;
}

// ───────────────────────── Number ticker ─────────────────────────
export function NumberTicker({ value, format }: { value: number; format?: (n: number) => string }) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const mv = useMotionValue(0);
  const spring = useSpring(mv, { damping: 40, stiffness: 140 });
  const f = React.useRef(format);
  React.useEffect(() => { f.current = format; });
  React.useEffect(() => { if (inView) mv.set(value); }, [inView, value, mv]);
  React.useEffect(() => spring.on("change", (v) => { if (ref.current) ref.current.textContent = f.current ? f.current(v) : Math.round(v).toLocaleString("en-IN"); }), [spring]);
  return <span ref={ref} className="num">{format ? format(0) : "0"}</span>;
}

// ───────────────────────── KPI card ─────────────────────────
export type KpiFormat = "int" | "inr" | "inr2" | "inrCompact" | "t" | "pct" | "acres" | "kg";
const KPI_FMT: Record<KpiFormat, (n: number) => string> = {
  int: (n) => Math.round(n).toLocaleString("en-IN"),
  inr: (n) => `₹${Math.round(n).toLocaleString("en-IN")}`,
  inr2: (n) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
  inrCompact: (n) => { const a = Math.abs(n); const s = n < 0 ? "-" : ""; return a >= 1e7 ? `${s}₹${(a / 1e7).toFixed(2)} Cr` : a >= 1e5 ? `${s}₹${(a / 1e5).toFixed(2)} L` : `${s}₹${Math.round(a).toLocaleString("en-IN")}`; },
  t: (n) => `${(n / 1000).toLocaleString("en-IN", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} t`,
  pct: (n) => `${n.toFixed(1)}%`,
  acres: (n) => `${n.toLocaleString("en-IN", { maximumFractionDigits: 1 })} ac`,
  kg: (n) => `${Math.round(n).toLocaleString("en-IN")} kg`,
};
export function Kpi({ label, value, format = "int", hint, icon, tone, delta, href, tag, className }: { label: string; value: number | null; format?: KpiFormat; hint?: React.ReactNode; icon?: React.ReactNode; tone?: Tone; delta?: { value: string; good?: boolean } | null; href?: string; tag?: React.ReactNode; className?: string }) {
  const body = (
    <Card className={cn("group relative h-full overflow-hidden p-4 transition hover:border-line-strong", href && "cursor-pointer", className)}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[12px] font-medium text-ink-3">{label}{tag}</div>
        {icon && <div className={cn("grid size-7 place-items-center rounded-lg [&_svg]:size-[15px]", tone === "warn" ? "bg-warn-bg text-warn" : tone === "bad" ? "bg-bad-bg text-bad" : tone === "info" ? "bg-info-bg text-info" : "bg-emerald-soft text-emerald-strong")}>{icon}</div>}
      </div>
      <div className="mt-2 text-[22px] font-semibold tracking-tight text-ink">{value == null ? <span className="text-ink-3">—</span> : <NumberTicker value={value} format={KPI_FMT[format]} />}</div>
      <div className="mt-1 flex items-center gap-2 text-[11.5px] text-ink-3">
        {delta && <span className={cn("font-medium", delta.good ? "text-ok" : "text-bad")}>{delta.value}</span>}
        {hint}
      </div>
    </Card>
  );
  return href ? <Link href={href} className="block h-full">{body}</Link> : body;
}

// ───────────────────────── Key-value ─────────────────────────
export function KV({ items, cols = 2 }: { items: { label: string; value: React.ReactNode; mono?: boolean; tip?: string }[]; cols?: 1 | 2 | 3 | 4 }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3.5", { 1: "grid-cols-1", 2: "grid-cols-1 sm:grid-cols-2", 3: "grid-cols-2 lg:grid-cols-3", 4: "grid-cols-2 lg:grid-cols-4" }[cols])}>
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="flex items-center gap-1 text-[11.5px] text-ink-3">{i.label}{i.tip && <InfoTip content={i.tip} />}</dt>
          <dd className={cn("mt-0.5 truncate text-[13px] text-ink", i.mono && "font-mono text-[12.5px]")}>{i.value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

// ───────────────────────── Empty state ─────────────────────────
export function EmptyState({ title, description, action, icon }: { title: string; description?: string; action?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line-strong bg-surface-2 px-6 py-12 text-center">
      <div className="bg-grid-light grid size-12 place-items-center rounded-xl border border-line bg-surface text-ink-3 [&_svg]:size-5">{icon ?? <Inbox />}</div>
      <div className="mt-3 text-[13.5px] font-medium">{title}</div>
      {description && <p className="mt-1 max-w-sm text-[12.5px] text-ink-3">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// ───────────────────────── Timeline ─────────────────────────
export function Timeline({ items }: { items: { id: string; title: React.ReactNode; meta?: React.ReactNode; body?: React.ReactNode; tone?: Tone; icon?: React.ReactNode }[] }) {
  return (
    <ol className="relative">
      {items.map((it, i) => (
        <motion.li key={it.id} initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i * 0.03, 0.4) }} className="relative flex gap-3 pb-4 last:pb-0">
          {i < items.length - 1 && <span className="absolute left-[11px] top-6 h-[calc(100%-18px)] w-px bg-line" />}
          <span className={cn("relative z-10 mt-0.5 grid size-[23px] shrink-0 place-items-center rounded-full border bg-surface [&_svg]:size-3", it.tone === "ok" ? "border-ok/30 text-ok" : it.tone === "warn" ? "border-warn/30 text-warn" : it.tone === "bad" ? "border-bad/30 text-bad" : it.tone === "info" ? "border-info/30 text-info" : it.tone === "brand" ? "border-emerald/40 text-emerald" : "border-line-strong text-ink-3")}>
            {it.icon ?? <span className="size-1.5 rounded-full bg-current" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] leading-snug text-ink">{it.title}</div>
            {it.meta && <div className="mt-0.5 text-[11.5px] text-ink-3">{it.meta}</div>}
            {it.body && <div className="mt-1.5">{it.body}</div>}
          </div>
        </motion.li>
      ))}
    </ol>
  );
}

// ───────────────────────── Data table ─────────────────────────
export type Column<T> = {
  key: string;
  header: React.ReactNode;
  cell?: (row: T) => React.ReactNode;
  value?: (row: T) => string | number | null | undefined; // used for sort, search & CSV
  align?: "left" | "right" | "center";
  className?: string;
  sortable?: boolean;
  hideOnMobile?: boolean;
  csv?: boolean;
};
export type FilterDef<T> = { key: string; label: string; options: { value: string; label: string }[]; get: (row: T) => string | null | undefined };

export function DataTable<T extends Record<string, unknown>>({
  rows, columns, searchPlaceholder = "Search…", searchKeys, filters = [], pageSize = 12, rowHref, onRowClick, exportName, toolbar, initialSort, emptyTitle = "No records found", emptyDescription, rowKey, compact, mobileCard, dense,
}: {
  rows: T[]; columns: Column<T>[]; searchPlaceholder?: string; searchKeys?: (keyof T | ((row: T) => string))[]; filters?: FilterDef<T>[]; pageSize?: number;
  rowHref?: (row: T) => string; onRowClick?: (row: T) => void; exportName?: string; toolbar?: React.ReactNode; initialSort?: { key: string; dir: "asc" | "desc" };
  emptyTitle?: string; emptyDescription?: string; rowKey?: (row: T) => string; compact?: boolean; mobileCard?: (row: T) => React.ReactNode; dense?: boolean;
}) {
  const router = useRouter();
  const [q, setQ] = React.useState("");
  const [fv, setFv] = React.useState<Record<string, string>>({});
  const [sort, setSort] = React.useState(initialSort ?? null);
  const [page, setPage] = React.useState(0);
  const [showFilters, setShowFilters] = React.useState(false);

  const valueOf = React.useCallback((row: T, c: Column<T>) => (c.value ? c.value(row) : (row[c.key] as string | number | null | undefined)), []);
  const filtered = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = rows.filter((r) => filters.every((f) => !fv[f.key] || f.get(r) === fv[f.key]));
    if (needle) {
      const keys = searchKeys ?? (columns.map((c) => c.key) as (keyof T)[]);
      out = out.filter((r) => keys.some((k) => String(typeof k === "function" ? k(r) : r[k] ?? "").toLowerCase().includes(needle)));
    }
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      if (col) out = [...out].sort((a, b) => {
        const va = valueOf(a, col), vb = valueOf(b, col);
        const r = va == null ? 1 : vb == null ? -1 : typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), undefined, { numeric: true });
        return sort.dir === "asc" ? r : -r;
      });
    }
    return out;
  }, [rows, q, fv, sort, filters, searchKeys, columns, valueOf]);
  const filterKey = `${q}|${JSON.stringify(fv)}`;
  const [seenKey, setSeenKey] = React.useState(filterKey);
  if (seenKey !== filterKey) { setSeenKey(filterKey); setPage(0); }
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const view = filtered.slice(page * pageSize, page * pageSize + pageSize);
  const activeFilters = Object.values(fv).filter(Boolean).length;

  const exportCsv = () => {
    const cols = columns.filter((c) => c.csv !== false && typeof c.header === "string");
    const data = filtered.map((r) => Object.fromEntries(cols.map((c) => [c.key, valueOf(r, c)])));
    downloadCSV(`${exportName ?? "export"}-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(data, cols.map((c) => ({ key: c.key, label: String(c.header) }))));
  };
  const click = (r: T) => (onRowClick ? onRowClick(r) : rowHref ? router.push(rowHref(r)) : undefined);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={searchPlaceholder} className="h-8 pl-8" aria-label="Search table" />
          {q && <button onClick={() => setQ("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink" aria-label="Clear search"><X className="size-3.5" /></button>}
        </div>
        {filters.length > 0 && (
          <>
            <div className="hidden items-center gap-2 lg:flex">
              {filters.map((f) => (
                <div key={f.key} className="w-40">
                  <NativeSelect aria-label={f.label} value={fv[f.key] ?? ""} onChange={(e) => setFv((s) => ({ ...s, [f.key]: e.target.value }))} className="h-8 text-[12.5px]">
                    <option value="">{f.label}: All</option>
                    {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </NativeSelect>
                </div>
              ))}
            </div>
            <Button size="sm" variant="secondary" className="lg:hidden" onClick={() => setShowFilters((s) => !s)}><SlidersHorizontal /> Filters{activeFilters ? ` (${activeFilters})` : ""}</Button>
            {activeFilters > 0 && <Button size="sm" variant="ghost" onClick={() => setFv({})}>Clear</Button>}
          </>
        )}
        <div className="ml-auto flex items-center gap-2">
          <span className="text-[12px] text-ink-3 num">{filtered.length} {filtered.length === 1 ? "record" : "records"}</span>
          {exportName && <Button size="sm" variant="secondary" onClick={exportCsv} disabled={!filtered.length}><Download /> CSV</Button>}
          {toolbar}
        </div>
        {showFilters && (
          <div className="grid w-full grid-cols-2 gap-2 lg:hidden">
            {filters.map((f) => (
              <NativeSelect key={f.key} aria-label={f.label} value={fv[f.key] ?? ""} onChange={(e) => setFv((s) => ({ ...s, [f.key]: e.target.value }))} className="h-8 text-[12.5px]">
                <option value="">{f.label}: All</option>
                {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </NativeSelect>
            ))}
          </div>
        )}
      </div>
      {filtered.length === 0 ? (
        <div className="p-4"><EmptyState title={emptyTitle} description={emptyDescription ?? (q || activeFilters ? "Try adjusting your search or filters." : undefined)} /></div>
      ) : (
        <>
          {mobileCard && (
            <div className="divide-y divide-line md:hidden">
              {view.map((r, i) => (
                <div key={rowKey ? rowKey(r) : i} onClick={() => click(r)} className={cn("px-4 py-3", (rowHref || onRowClick) && "cursor-pointer active:bg-surface-2")}>{mobileCard(r)}</div>
              ))}
            </div>
          )}
          <div className={cn("scrollbar-thin overflow-x-auto", mobileCard && "hidden md:block")}>
            <table className="w-full border-collapse text-[12.5px]">
              <thead>
                <tr className="border-b border-line bg-surface-2/70">
                  {columns.map((c) => {
                    const active = sort?.key === c.key;
                    const canSort = c.sortable !== false && typeof c.header === "string";
                    return (
                      <th key={c.key} scope="col" className={cn("whitespace-nowrap px-3 py-2 text-[11.5px] font-medium text-ink-3", c.align === "right" ? "text-right" : c.align === "center" ? "text-center" : "text-left", c.hideOnMobile && "hidden md:table-cell", c.className)} aria-sort={active ? (sort!.dir === "asc" ? "ascending" : "descending") : undefined}>
                        {canSort ? (
                          <button className={cn("inline-flex items-center gap-1 hover:text-ink", active && "text-ink")} onClick={() => setSort((s) => (s?.key === c.key ? (s.dir === "asc" ? { key: c.key, dir: "desc" } : null) : { key: c.key, dir: "asc" }))}>
                            {c.header}
                            {active ? sort!.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-30" />}
                          </button>
                        ) : c.header}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {view.map((r, i) => (
                  <tr key={rowKey ? rowKey(r) : i} onClick={() => click(r)} onKeyDown={(e) => e.key === "Enter" && click(r)} tabIndex={rowHref || onRowClick ? 0 : undefined} className={cn("border-b border-line/70 transition-colors last:border-0", (rowHref || onRowClick) && "cursor-pointer hover:bg-surface-2 focus-visible:bg-emerald-soft/40")}>
                    {columns.map((c) => (
                      <td key={c.key} className={cn("px-3 text-ink-2", compact || dense ? "py-1.5" : "py-2.5", c.align === "right" ? "text-right num" : c.align === "center" ? "text-center" : "text-left", c.hideOnMobile && "hidden md:table-cell", c.className)}>
                        {c.cell ? c.cell(r) : String(valueOf(r, c) ?? "—")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="flex items-center justify-between border-t border-line px-3 py-2 text-[12px] text-ink-3">
              <span className="num">{page * pageSize + 1}–{Math.min(filtered.length, (page + 1) * pageSize)} of {filtered.length}</span>
              <div className="flex items-center gap-1">
                <Button size="iconSm" variant="ghost" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0} aria-label="Previous page"><ChevronLeft /></Button>
                <span className="num px-1">{page + 1} / {pages}</span>
                <Button size="iconSm" variant="ghost" onClick={() => setPage((p) => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1} aria-label="Next page"><ChevronRight /></Button>
              </div>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

/** ID cell: monospace link-like identifier. */
export function IdCell({ id, href }: { id: string; href?: string }) {
  const cls = "font-mono text-[12px] font-medium text-ink";
  return href ? <Link href={href} onClick={(e) => e.stopPropagation()} className={cn(cls, "hover:text-emerald-strong hover:underline")}>{id}</Link> : <span className={cls}>{id}</span>;
}

export function SimNote({ children, kind = "SIMULATED" }: { children: React.ReactNode; kind?: React.ComponentProps<typeof DemoTag>["kind"] }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-dashed border-amber-300/70 bg-amber-50/60 px-3 py-2 text-[12px] leading-relaxed text-amber-900">
      <DemoTag kind={kind} className="mt-px" />
      <span>{children}</span>
    </div>
  );
}

export function Meter({ value, max, label, format }: { value: number; max: number; label?: string; format?: (n: number) => string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="min-w-24">
      <div className="mb-1 flex justify-between text-[11px] text-ink-3"><span>{label}</span><span className="num">{format ? `${format(value)} / ${format(max)}` : `${Math.round(pct)}%`}</span></div>
      <div className="h-1.5 overflow-hidden rounded-full bg-sunken"><div className={cn("h-full rounded-full", pct >= 100 ? "bg-ok" : pct > 60 ? "bg-emerald" : "bg-warn")} style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

/** Horizontal workflow stepper. Completed steps green, current emerald ring, terminal-cancelled red. */
export function Stepper({ stages, current, cancelled, labels }: { stages: readonly string[]; current: string; cancelled?: boolean; labels?: Record<string, string> }) {
  const idx = stages.indexOf(current);
  return (
    <ol className="scrollbar-thin flex items-center gap-0 overflow-x-auto pb-1" aria-label="Workflow progress">
      {stages.map((st, i) => {
        const done = !cancelled && i < idx;
        const cur = !cancelled && i === idx;
        return (
          <li key={st} className="flex min-w-0 items-center" aria-current={cur ? "step" : undefined}>
            <div className="flex flex-col items-center gap-1 px-1">
              <span className={cn("grid size-6 place-items-center rounded-full border text-[10.5px] font-semibold transition", done ? "border-ok bg-ok text-white" : cur ? "border-emerald bg-emerald-soft text-emerald-strong ring-4 ring-emerald/15" : "border-line-strong bg-surface text-ink-3")}>{done ? "✓" : i + 1}</span>
              <span className={cn("whitespace-nowrap text-[10.5px]", cur ? "font-semibold text-ink" : "text-ink-3")}>{labels?.[st] ?? statusMeta(st).label}</span>
            </div>
            {i < stages.length - 1 && <span className={cn("mb-4 h-px w-6 shrink-0 sm:w-10", done ? "bg-ok" : "bg-line-strong")} />}
          </li>
        );
      })}
      {cancelled && <li className="ml-3"><Badge tone="bad" dot>Cancelled</Badge></li>}
    </ol>
  );
}
