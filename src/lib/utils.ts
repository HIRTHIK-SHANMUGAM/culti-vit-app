import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const inr0 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const n1 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
const n2 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

export const fmt = {
  inr: (v: number | null | undefined) => (v == null ? "—" : inr0.format(v)),
  inr2: (v: number | null | undefined) => (v == null ? "—" : inr2.format(v)),
  /** Compact INR: ₹4.2L, ₹1.3Cr */
  inrCompact: (v: number | null | undefined) => {
    if (v == null) return "—";
    const a = Math.abs(v);
    const s = v < 0 ? "-" : "";
    if (a >= 1e7) return `${s}₹${n2.format(a / 1e7)} Cr`;
    if (a >= 1e5) return `${s}₹${n2.format(a / 1e5)} L`;
    if (a >= 1e3) return `${s}₹${n1.format(a / 1e3)}k`;
    return `${s}₹${n0.format(a)}`;
  },
  num: (v: number | null | undefined, d = 0) => (v == null ? "—" : d === 0 ? n0.format(v) : d === 1 ? n1.format(v) : n2.format(v)),
  kg: (v: number | null | undefined) => (v == null ? "—" : `${n0.format(v)} kg`),
  /** kg → tonnes */
  t: (v: number | null | undefined, d = 1) => (v == null ? "—" : `${(v / 1000).toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: 0 })} t`),
  pct: (v: number | null | undefined, d = 1) => (v == null ? "—" : `${v.toFixed(d)}%`),
  acres: (v: number | null | undefined) => (v == null ? "—" : `${n2.format(v)} ac`),
  date: (iso: string | null | undefined) => (iso ? new Date(iso.length === 10 ? iso + "T00:00:00Z" : iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "—"),
  dateShort: (iso: string | null | undefined) => (iso ? new Date(iso.length === 10 ? iso + "T00:00:00Z" : iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" }) : "—"),
  dateTime: (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }) : "—"),
  time: (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }) : "—"),
  ago: (iso: string | null | undefined, now = Date.now()) => {
    if (!iso) return "—";
    const s = Math.round((now - new Date(iso).getTime()) / 1000);
    if (s < -60) return `in ${fmt.dur(-s)}`;
    if (s < 60) return "just now";
    return `${fmt.dur(s)} ago`;
  },
  dur: (sec: number) => {
    if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))}m`;
    if (sec < 86400) return `${Math.round(sec / 3600)}h`;
    return `${Math.round(sec / 86400)}d`;
  },
  label: (s: string | null | undefined) => (s ? s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) : "—"),
};

export function toCSV(rows: Record<string, unknown>[], columns?: { key: string; label: string }[]) {
  if (!rows.length) return "";
  const cols = columns ?? Object.keys(rows[0]).map((k) => ({ key: k, label: k }));
  const esc = (v: unknown) => {
    const s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map((c) => esc(c.label)).join(","), ...rows.map((r) => cols.map((c) => esc(r[c.key])).join(","))].join("\n");
}

export function downloadCSV(filename: string, csv: string) {
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const todayISO = () => new Date().toISOString().slice(0, 10);
export const addDays = (iso: string, d: number) => new Date(new Date(iso.slice(0, 10) + "T00:00:00Z").getTime() + d * 86400000).toISOString().slice(0, 10);
