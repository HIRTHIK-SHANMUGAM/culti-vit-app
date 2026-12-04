"use client";
import { motion } from "motion/react";
import { Sprout, Truck, Warehouse, Factory, PackageCheck, IndianRupee } from "lucide-react";

const STEPS = [
  { icon: Sprout, label: "Farmers & land" },
  { icon: Truck, label: "Collection" },
  { icon: Warehouse, label: "Inventory" },
  { icon: Factory, label: "Production" },
  { icon: PackageCheck, label: "Products" },
  { icon: IndianRupee, label: "Revenue" },
];

/** Animated traceability chain: a pulse travels along the biomass value chain. */
export function FlowVisual() {
  return (
    <div className="glass relative rounded-2xl p-5">
      <div className="flex items-center justify-between">
        {STEPS.map((s, i) => (
          <div key={s.label} className="relative flex flex-1 flex-col items-center">
            {i < STEPS.length - 1 && (
              <div className="absolute left-1/2 top-5 h-px w-full overflow-hidden bg-white/10">
                <motion.div className="h-px w-1/3 bg-gradient-to-r from-transparent via-emerald-300 to-transparent" initial={{ x: "-100%" }} animate={{ x: "300%" }} transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.27, ease: "easeInOut", repeatDelay: 0.6 }} />
              </div>
            )}
            <motion.div className="relative z-10 grid size-10 place-items-center rounded-xl border border-white/10 bg-forest-900 text-emerald-300 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.08 }}>
              <s.icon className="size-[18px]" />
            </motion.div>
            <span className="mt-2 text-center text-[10.5px] text-white/55">{s.label}</span>
          </div>
        ))}
      </div>
      <div className="mt-5 grid grid-cols-3 gap-3 border-t border-white/10 pt-4 text-[11px]">
        {[["12", "AI agents (simulated)"], ["23", "Connected modules"], ["100%", "Lot-level traceability"]].map(([v, l]) => (
          <div key={l}>
            <div className="font-mono text-[18px] font-semibold text-white">{v}</div>
            <div className="text-white/45">{l}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
