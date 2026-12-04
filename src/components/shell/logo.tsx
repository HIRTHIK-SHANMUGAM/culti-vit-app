import { cn } from "@/lib/utils";

/** FibreFlow mark: three flowing fibre strands converging into a leaf-shaped node. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden>
      <defs>
        <linearGradient id="ff-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#34d399" />
          <stop offset="1" stopColor="#0f9f6e" />
        </linearGradient>
        <linearGradient id="ff-m" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
          <stop offset="1" stopColor="#c9d1cc" stopOpacity="0.6" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="#0a1f17" />
      <rect x="0.5" y="0.5" width="31" height="31" rx="8.5" fill="none" stroke="url(#ff-m)" strokeOpacity="0.25" />
      <path d="M6 22c5-1 7-5 10-9s6-6 10-6" stroke="url(#ff-g)" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d="M6 16.5c4-.6 6-2.8 8.6-5.4" stroke="#34d399" strokeOpacity="0.55" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <path d="M10 26c4-.5 7-3 9.5-6.5s5-5 7.5-5" stroke="#a7f3d0" strokeOpacity="0.5" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <circle cx="26" cy="7" r="2.2" fill="#34d399" />
    </svg>
  );
}

export function Wordmark({ className, dark }: { className?: string; dark?: boolean }) {
  return (
    <span className={cn("text-[15px] font-semibold tracking-tight", dark ? "text-white" : "text-ink", className)}>
      Fibre<span className="text-emerald-400">Flow</span>
    </span>
  );
}
