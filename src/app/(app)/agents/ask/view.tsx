"use client";
import * as React from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import { ArrowUp, RotateCcw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui";
import { PageHeader } from "@/components/data";
import { AgentAvatar, AnswerView, SimAiBanner } from "@/components/ai";
import { askFibreFlowAction } from "@/server/actions/ai";
import type { Answer } from "@/server/agents/runtime";

type Msg = { id: number; role: "user"; text: string } | { id: number; role: "agent"; answer?: Answer; error?: string };

export function AskView({ prompts, userName }: { prompts: string[]; userName: string }) {
  const [msgs, setMsgs] = React.useState<Msg[]>([]);
  const [input, setInput] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const end = React.useRef<HTMLDivElement>(null);
  const idRef = React.useRef(0);
  React.useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, busy]);

  const ask = async (text: string) => {
    const question = text.trim();
    if (!question || busy) return;
    setInput("");
    setMsgs((m) => [...m, { id: ++idRef.current, role: "user", text: question }]);
    setBusy(true);
    try {
      const res = await askFibreFlowAction({ question });
      await new Promise((r) => setTimeout(r, 350)); // brief pause so the answer does not feel instant/robotic
      setMsgs((m) => [...m, res.ok ? { id: ++idRef.current, role: "agent", answer: res.data } : { id: ++idRef.current, role: "agent", error: res.error }]);
    } catch {
      setMsgs((m) => [...m, { id: ++idRef.current, role: "agent", error: "Something went wrong. Please try again." }]);
    } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col">
      <PageHeader eyebrow={<Link href="/agents">AI Agent Center</Link>} title="Ask FibreFlow" description="Chief Operations Agent · answers from your live data, with sources." actions={msgs.length > 0 && <Button variant="ghost" size="sm" onClick={() => setMsgs([])}><RotateCcw /> New conversation</Button>} />
      <SimAiBanner />
      <div className="mt-4 min-h-[46vh] space-y-5 pb-4" aria-live="polite">
        {msgs.length === 0 && (
          <div className="rounded-2xl border border-line bg-surface p-6 text-center">
            <div className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-forest-900 text-emerald-300"><Sparkles className="size-6" /></div>
            <h2 className="text-[17px] font-semibold">Hello {userName}, what would you like to know?</h2>
            <p className="mx-auto mt-1 max-w-md text-[13px] text-ink-3">Ask about stock, farmers, land, orders, collections, production, machines, product economics, finance, exceptions or approvals.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">{prompts.map((p) => <button key={p} onClick={() => ask(p)} className="rounded-full border border-line bg-surface-2 px-3 py-1.5 text-[12.5px] text-ink-2 transition hover:border-emerald hover:bg-emerald-soft hover:text-emerald-strong">{p}</button>)}</div>
          </div>
        )}
        <AnimatePresence initial={false}>
          {msgs.map((m) => (
            <motion.div key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className={m.role === "user" ? "flex justify-end" : "flex gap-3"}>
              {m.role === "user" ? (
                <div className="max-w-[80%] rounded-2xl rounded-br-md bg-forest-900 px-4 py-2.5 text-[13.5px] text-white">{m.text}</div>
              ) : (
                <>
                  <AgentAvatar agent={m.answer?.agent ?? "chief"} />
                  <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-line bg-surface p-4 shadow-sm">
                    {m.answer ? <AnswerView answer={m.answer} onFollowUp={ask} /> : <p role="alert" className="text-[13px] text-bad">{m.error}</p>}
                  </div>
                </>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
        {busy && <div className="flex gap-3"><AgentAvatar agent="chief" /><div className="flex items-center gap-1 rounded-2xl border border-line bg-surface px-4 py-3" aria-label="Thinking">{[0, 1, 2].map((i) => <span key={i} className="size-1.5 animate-bounce rounded-full bg-ink-3" style={{ animationDelay: `${i * 120}ms` }} />)}</div></div>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(input); }} className="sticky bottom-3 flex items-end gap-2 rounded-2xl border border-line-strong bg-surface p-2 shadow-lg">
        <textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(input); } }} rows={1} maxLength={300} placeholder="Ask FibreFlow… e.g. “Which product has the best margin?”" aria-label="Question" className="max-h-32 min-h-10 flex-1 resize-none bg-transparent px-3 py-2 text-[14px] outline-none placeholder:text-ink-3" />
        <Button type="submit" size="md" disabled={!input.trim() || busy} aria-label="Send"><ArrowUp /></Button>
      </form>
    </div>
  );
}
