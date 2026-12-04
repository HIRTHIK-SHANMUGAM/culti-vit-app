"use client";
import Link from "next/link";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { Badge, DemoTag } from "@/components/ui";
import { AGENT_META } from "@/lib/agents";
import { cn } from "@/lib/utils";
import type { Answer, Block } from "@/server/agents/runtime";

export function AgentAvatar({ agent, size = 36 }: { agent: string; size?: number }) {
  const m = AGENT_META[agent];
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-xl font-semibold text-white shadow-sm" style={{ width: size, height: size, background: m?.color ?? "#0f9f6e", fontSize: size * 0.34 }}>
      {m?.initials ?? <Sparkles className="size-4" />}
    </span>
  );
}

export function SimAiBanner({ children }: { children?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-violet-200 bg-violet-50/70 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-violet-900">
      <DemoTag kind="SIMULATED AI" className="mt-0.5 shrink-0" />
      <span>{children ?? "This agent is a demonstration. Its behaviour is scripted and rule-based over your FibreFlow data — no language model or external AI service is used. It can only propose actions; an administrator approves them."}</span>
    </div>
  );
}

const toneText = { ok: "text-ok", warn: "text-warn", bad: "text-bad" } as const;

function BlockView({ b }: { b: Block }) {
  switch (b.type) {
    case "text": return <p className="text-[13.5px] leading-relaxed text-ink">{b.text}</p>;
    case "metrics":
      return (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {b.items.map((m) => (
            <div key={m.label} className="rounded-xl border border-line bg-surface-2/60 px-3 py-2.5">
              <div className="text-[11px] font-medium text-ink-3">{m.label}</div>
              <div className={cn("num mt-0.5 text-[17px] font-semibold", m.tone && toneText[m.tone])}>{m.value}</div>
              {m.hint && <div className="text-[11px] text-ink-3">{m.hint}</div>}
            </div>
          ))}
        </div>
      );
    case "table":
      return (
        <div className="overflow-hidden rounded-xl border border-line">
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead><tr className="bg-surface-2 text-left text-[11px] uppercase tracking-wide text-ink-3">{b.columns.map((c) => <th key={c} className="whitespace-nowrap px-3 py-2 font-medium">{c}</th>)}</tr></thead>
              <tbody>{b.rows.map((r, i) => <tr key={i} className="border-t border-line/70">{r.map((c, j) => <td key={j} className={cn("px-3 py-2", typeof c === "number" && "num text-right")}>{c}</td>)}</tr>)}</tbody>
            </table>
          </div>
          {b.caption && <div className="border-t border-line px-3 py-1.5 text-[11px] text-ink-3">{b.caption}</div>}
        </div>
      );
    case "list": return <ul className="list-disc space-y-1 pl-5 text-[13px] text-ink-2">{b.items.map((i) => <li key={i}>{i}</li>)}</ul>;
    case "bar": {
      const max = Math.max(...b.items.map((i) => i.value), 1);
      return (
        <div>
          <div className="mb-1.5 text-[11.5px] font-medium text-ink-3">{b.title}</div>
          <div className="space-y-1.5">
            {b.items.map((i) => (
              <div key={i.label} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-2 text-[12px]">
                <span className="truncate text-ink-2" title={i.label}>{i.label}</span>
                <span className="h-2 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full bg-emerald" style={{ width: `${Math.max(2, (i.value / max) * 100)}%` }} /></span>
                <span className="num text-ink-3">{i.display}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }
  }
}

export function AnswerView({ answer, onFollowUp }: { answer: Answer; onFollowUp?: (q: string) => void }) {
  const m = AGENT_META[answer.agent];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[14.5px] font-semibold">{answer.title}</h3>
        <Badge tone="brand">{m?.name ?? "Agent"}</Badge>
        <DemoTag kind="SIMULATED AI" />
      </div>
      {answer.blocks.map((b, i) => <BlockView key={i} b={b} />)}
      {answer.sources.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11.5px] text-ink-3">
          <span>Sources:</span>
          {answer.sources.map((s) => <Link key={s.href + s.label} href={s.href} className="inline-flex items-center gap-0.5 rounded-md border border-line bg-surface px-1.5 py-0.5 font-medium text-ink-2 hover:border-emerald hover:text-emerald-strong">{s.label}<ArrowUpRight className="size-3" /></Link>)}
        </div>
      )}
      {onFollowUp && answer.followUps && answer.followUps.length > 0 && (
        <div className="flex flex-wrap gap-1.5">{answer.followUps.map((f) => <button key={f} onClick={() => onFollowUp(f)} className="rounded-full border border-line bg-surface px-2.5 py-1 text-[12px] text-ink-2 transition hover:border-emerald hover:text-emerald-strong">{f}</button>)}</div>
      )}
    </div>
  );
}
