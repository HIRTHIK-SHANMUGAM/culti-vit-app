"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarRange } from "lucide-react";
import { Segmented } from "@/components/ui";

export function RangeFilter({ value, options }: { value: string; options: { value: string; label: string }[] }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  return (
    <div className="flex items-center gap-2">
      <CalendarRange className="size-4 text-ink-3" aria-hidden />
      <Segmented size="sm" value={value} onChange={(v) => { const p = new URLSearchParams(sp); p.set("range", v); router.push(`${path}?${p}`, { scroll: false }); }} options={options} />
    </div>
  );
}

/** Tabs synced to ?tab= so detail pages can be deep-linked. */
export function useTabParam(def: string) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const tab = sp.get("tab") ?? def;
  return [tab, (v: string) => { const p = new URLSearchParams(sp); p.set("tab", v); router.replace(`${path}?${p}`, { scroll: false }); }] as const;
}
