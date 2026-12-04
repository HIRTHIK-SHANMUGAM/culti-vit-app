"use client";
/**
 * FibreFlow UI primitives — shadcn/ui-style, built on Radix primitives + Tailwind tokens.
 * Kept in one module so every page shares identical spacing, radii and states.
 */
import * as React from "react";
import { Dialog as D, Tabs as T, DropdownMenu as DM, Popover as P, Tooltip as TT, Switch as SW, Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { X, Loader2, ChevronDown, Info } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

// ───────────────────────── Button ─────────────────────────
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg text-[13px] font-medium transition-[background,box-shadow,color,transform] duration-150 disabled:pointer-events-none disabled:opacity-50 active:translate-y-px [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-emerald text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_1px_2px_rgb(8_122_84/0.4)] hover:bg-emerald-strong",
        dark: "bg-forest-900 text-white hover:bg-forest-800 shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]",
        secondary: "bg-surface text-ink border border-line shadow-[0_1px_1px_rgb(0_0_0/0.03)] hover:bg-surface-2 hover:border-line-strong",
        ghost: "text-ink-2 hover:bg-sunken hover:text-ink",
        danger: "bg-bad text-white hover:brightness-95",
        outlineDanger: "border border-bad/30 text-bad hover:bg-bad-bg",
        link: "text-emerald-strong underline-offset-4 hover:underline px-0 h-auto",
      },
      size: { sm: "h-8 px-2.5 text-[12.5px]", md: "h-9 px-3.5", lg: "h-10 px-4 text-sm", icon: "size-9", iconSm: "size-8" },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild, loading, children, disabled, ...props }, ref) => {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} disabled={disabled || loading} {...props}>
      {asChild ? children : (<>{loading && <Loader2 className="animate-spin" />}{children}</>)}
    </Comp>
  );
});
Button.displayName = "Button";

// ───────────────────────── Inputs ─────────────────────────
const field = "w-full rounded-lg border border-line bg-surface px-3 text-[13px] text-ink placeholder:text-ink-3 shadow-[inset_0_1px_1px_rgb(0_0_0/0.02)] transition focus:border-emerald focus:outline-none focus:ring-3 focus:ring-emerald/15 disabled:bg-sunken disabled:text-ink-3 aria-[invalid=true]:border-bad aria-[invalid=true]:ring-bad/10";
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => <input ref={ref} className={cn(field, "h-9", className)} {...p} />);
Input.displayName = "Input";
export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => <textarea ref={ref} className={cn(field, "min-h-20 py-2", className)} {...p} />);
Textarea.displayName = "Textarea";
export const NativeSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...p }, ref) => (
  <div className="relative">
    <select ref={ref} className={cn(field, "h-9 appearance-none pr-8", className)} {...p}>{children}</select>
    <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
  </div>
));
NativeSelect.displayName = "NativeSelect";

export function Label({ className, ...p }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("text-[12px] font-medium text-ink-2", className)} {...p} />;
}
export function Field({ label, error, hint, children, className, required, htmlFor }: { label: string; error?: string; hint?: string; children: React.ReactNode; className?: string; required?: boolean; htmlFor?: string }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}{required && <span className="text-bad"> *</span>}</Label>
      {children}
      {error ? <p role="alert" className="text-[11.5px] text-bad">{error}</p> : hint ? <p className="text-[11.5px] text-ink-3">{hint}</p> : null}
    </div>
  );
}
export function Switch({ checked, onCheckedChange, id, label }: { checked: boolean; onCheckedChange: (v: boolean) => void; id?: string; label?: string }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-ink-2">
      <SW.Root id={id} checked={checked} onCheckedChange={onCheckedChange} className="relative h-5 w-9 rounded-full bg-line-strong transition data-[state=checked]:bg-emerald">
        <SW.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow transition data-[state=checked]:translate-x-[18px]" />
      </SW.Root>
      {label}
    </label>
  );
}

// ───────────────────────── Card ─────────────────────────
export function Card({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-[var(--radius-card)] border border-line bg-surface shadow-[var(--shadow-card)]", className)} {...p} />;
}
export function CardHeader({ title, description, action, className, icon }: { title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; className?: string; icon?: React.ReactNode }) {
  return (
    <div className={cn("flex items-start justify-between gap-3 px-5 pt-4 pb-3", className)}>
      <div className="flex min-w-0 items-start gap-2.5">
        {icon && <div className="mt-0.5 text-ink-3 [&_svg]:size-4">{icon}</div>}
        <div className="min-w-0">
          <h3 className="text-[13.5px] font-semibold tracking-tight text-ink">{title}</h3>
          {description && <p className="mt-0.5 text-[12px] text-ink-3">{description}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}
export function CardBody({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-5 pb-5", className)} {...p} />;
}

// ───────────────────────── Badges ─────────────────────────
export const toneClass = {
  ok: "bg-ok-bg text-ok ring-ok/15",
  warn: "bg-warn-bg text-warn ring-warn/15",
  bad: "bg-bad-bg text-bad ring-bad/15",
  info: "bg-info-bg text-info ring-info/15",
  neutral: "bg-neutral-bg text-neutral ring-neutral/10",
  brand: "bg-emerald-soft text-emerald-strong ring-emerald/20",
  dark: "bg-forest-900 text-emerald-300 ring-white/10",
} as const;
export type Tone = keyof typeof toneClass;
export function Badge({ tone = "neutral", className, children, dot }: { tone?: Tone; className?: string; children: React.ReactNode; dot?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset", toneClass[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

/** Labels for simulated / demo / not-connected data. Always visible, never colour-only. */
export function DemoTag({ kind = "SIMULATED", className, title }: { kind?: "SIMULATED" | "DEMO DATA" | "NOT CONNECTED" | "SIMULATED AI" | "ESTIMATE" | "RULE-BASED"; className?: string; title?: string }) {
  const tone: Record<string, string> = {
    SIMULATED: "border-amber-300/70 bg-amber-50 text-amber-800",
    "DEMO DATA": "border-sky-300/60 bg-sky-50 text-sky-800",
    "NOT CONNECTED": "border-slate-300 bg-slate-50 text-slate-600",
    "SIMULATED AI": "border-violet-300/60 bg-violet-50 text-violet-800",
    ESTIMATE: "border-orange-300/60 bg-orange-50 text-orange-800",
    "RULE-BASED": "border-teal-300/60 bg-teal-50 text-teal-800",
  };
  return (
    <span title={title} className={cn("inline-flex items-center gap-1 rounded border border-dashed px-1.5 py-px font-mono text-[9.5px] font-semibold tracking-wider", tone[kind], className)}>
      {kind}
    </span>
  );
}

// ───────────────────────── Tabs (animated indicator) ─────────────────────────
export function Tabs({ value, onValueChange, defaultValue, children, className }: { value?: string; onValueChange?: (v: string) => void; defaultValue?: string; children: React.ReactNode; className?: string }) {
  return <T.Root value={value} onValueChange={onValueChange} defaultValue={defaultValue} className={className}>{children}</T.Root>;
}
const TabsCtx = React.createContext<{ id: string }>({ id: "tabs" });
export function TabsList({ children, className }: { children: React.ReactNode; className?: string }) {
  const id = React.useId();
  return (
    <TabsCtx.Provider value={{ id }}>
      <T.List className={cn("scrollbar-thin flex items-center gap-1 overflow-x-auto border-b border-line", className)}>{children}</T.List>
    </TabsCtx.Provider>
  );
}
export function TabsTrigger({ value, children, count }: { value: string; children: React.ReactNode; count?: number }) {
  const { id } = React.useContext(TabsCtx);
  return (
    <T.Trigger value={value} className="group relative flex h-10 items-center gap-1.5 px-3 text-[13px] font-medium text-ink-3 transition hover:text-ink data-[state=active]:text-ink [&_svg]:size-4">
      {children}
      {count !== undefined && <span className="rounded bg-sunken px-1 text-[10.5px] text-ink-3 num">{count}</span>}
      <TabIndicator id={id} />
    </T.Trigger>
  );
}
function TabIndicator({ id }: { id: string }) {
  return <span className="pointer-events-none absolute inset-x-2 -bottom-px hidden h-0.5 rounded-full bg-emerald group-data-[state=active]:block" data-indicator={id} />;
}
export const TabsContent = ({ value, children, className }: { value: string; children: React.ReactNode; className?: string }) => (
  <T.Content value={value} className={cn("animate-[fade-up_0.25s_ease-out] pt-5 focus:outline-none", className)}>{children}</T.Content>
);

/** Segmented control (pill toggle) with spring indicator. */
export function Segmented<T extends string>({ value, onChange, options, size = "md" }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[]; size?: "sm" | "md" }) {
  const id = React.useId();
  return (
    <div role="tablist" className="inline-flex rounded-lg border border-line bg-sunken p-0.5">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)} className={cn("relative rounded-md px-2.5 font-medium text-ink-3 transition-colors hover:text-ink aria-selected:text-ink [&_svg]:size-3.5", size === "sm" ? "h-7 text-[12px]" : "h-8 text-[12.5px]")}>
          {value === o.value && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-md bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.08)]" transition={{ type: "spring", bounce: 0.18, duration: 0.4 }} />}
          <span className="relative inline-flex items-center gap-1.5">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

// ───────────────────────── Dialog & Drawer ─────────────────────────
export function Dialog({ open, onOpenChange, title, description, children, footer, size = "md", trigger }: { open?: boolean; onOpenChange?: (v: boolean) => void; title: React.ReactNode; description?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; size?: "sm" | "md" | "lg" | "xl"; trigger?: React.ReactNode }) {
  const w = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl", xl: "max-w-5xl" }[size];
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <D.Trigger asChild>{trigger}</D.Trigger>}
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-forest-950/40 backdrop-blur-[2px] data-[state=open]:animate-[fade-up_0.2s]" />
        <D.Content className={cn("fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-line bg-surface shadow-[var(--shadow-pop)] focus:outline-none data-[state=open]:animate-[fade-up_0.22s_ease-out]", w)}>
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              <D.Title className="text-[15px] font-semibold tracking-tight">{title}</D.Title>
              {description ? <D.Description className="mt-0.5 text-[12.5px] text-ink-3">{description}</D.Description> : <D.Description className="sr-only">{typeof title === "string" ? title : "Dialog"}</D.Description>}
            </div>
            <D.Close className="rounded-md p-1 text-ink-3 hover:bg-sunken hover:text-ink" aria-label="Close"><X className="size-4" /></D.Close>
          </div>
          <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex items-center justify-end gap-2 border-t border-line bg-surface-2 px-5 py-3 rounded-b-2xl">{footer}</div>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function Drawer({ open, onOpenChange, title, description, children, footer, width = "max-w-xl" }: { open: boolean; onOpenChange: (v: boolean) => void; title: React.ReactNode; description?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; width?: string }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-forest-950/30" />
        <D.Content className={cn("fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-line bg-surface shadow-[var(--shadow-pop)] focus:outline-none data-[state=open]:animate-[slide-in_0.25s_ease-out]", width)} style={{ animationName: "none" }}>
          <motion.div initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ type: "spring", bounce: 0, duration: 0.35 }} className="flex h-full flex-col">
            <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
              <div>
                <D.Title className="text-[15px] font-semibold tracking-tight">{title}</D.Title>
                {description ? <D.Description className="mt-0.5 text-[12.5px] text-ink-3">{description}</D.Description> : <D.Description className="sr-only">Details</D.Description>}
              </div>
              <D.Close className="rounded-md p-1 text-ink-3 hover:bg-sunken hover:text-ink" aria-label="Close"><X className="size-4" /></D.Close>
            </div>
            <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-4">{children}</div>
            {footer && <div className="flex items-center justify-end gap-2 border-t border-line bg-surface-2 px-5 py-3">{footer}</div>}
          </motion.div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

// ───────────────────────── Menus / popovers / tooltip ─────────────────────────
export const Menu = DM.Root;
export const MenuTrigger = DM.Trigger;
export function MenuContent({ children, align = "end", className }: { children: React.ReactNode; align?: "start" | "end" | "center"; className?: string }) {
  return (
    <DM.Portal>
      <DM.Content align={align} sideOffset={6} className={cn("z-50 min-w-48 rounded-xl border border-line bg-surface p-1 shadow-[var(--shadow-pop)] data-[state=open]:animate-[fade-up_0.15s]", className)}>{children}</DM.Content>
    </DM.Portal>
  );
}
export function MenuItem({ children, onSelect, danger, disabled }: { children: React.ReactNode; onSelect?: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <DM.Item disabled={disabled} onSelect={onSelect} className={cn("flex cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-sunken [&_svg]:size-4 [&_svg]:text-ink-3", danger && "text-bad")}>{children}</DM.Item>
  );
}
export const MenuLabel = ({ children }: { children: React.ReactNode }) => <DM.Label className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-3">{children}</DM.Label>;
export const MenuSeparator = () => <DM.Separator className="my-1 h-px bg-line" />;

export function Popover({ trigger, children, align = "end", className }: { trigger: React.ReactNode; children: React.ReactNode; align?: "start" | "end" | "center"; className?: string }) {
  return (
    <P.Root>
      <P.Trigger asChild>{trigger}</P.Trigger>
      <P.Portal>
        <P.Content align={align} sideOffset={8} className={cn("z-50 rounded-xl border border-line bg-surface shadow-[var(--shadow-pop)] focus:outline-none data-[state=open]:animate-[fade-up_0.15s]", className)}>{children}</P.Content>
      </P.Portal>
    </P.Root>
  );
}

export function Tip({ content, children, side = "top" }: { content: React.ReactNode; children: React.ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <TT.Provider delayDuration={250}>
      <TT.Root>
        <TT.Trigger asChild>{children}</TT.Trigger>
        <TT.Portal>
          <TT.Content side={side} sideOffset={6} className="z-[60] max-w-xs rounded-lg bg-forest-950 px-2.5 py-1.5 text-[11.5px] leading-snug text-white shadow-lg">{content}</TT.Content>
        </TT.Portal>
      </TT.Root>
    </TT.Provider>
  );
}
export function InfoTip({ content }: { content: React.ReactNode }) {
  return (
    <Tip content={content}>
      <button type="button" aria-label="More information" className="inline-flex text-ink-3 hover:text-ink"><Info className="size-3.5" /></button>
    </Tip>
  );
}

// ───────────────────────── Misc ─────────────────────────
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-sunken", className)} />;
}
export function Progress({ value, tone = "brand", className, label }: { value: number; tone?: "brand" | "warn" | "bad" | "info"; className?: string; label?: string }) {
  const c = { brand: "bg-emerald", warn: "bg-warn", bad: "bg-bad", info: "bg-info" }[tone];
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-sunken", className)} role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <motion.div className={cn("h-full rounded-full", c)} initial={{ width: 0 }} animate={{ width: `${v}%` }} transition={{ duration: 0.6, ease: "easeOut" }} />
    </div>
  );
}
export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-line bg-surface-2 px-1 font-mono text-[10.5px] text-ink-3">{children}</kbd>;
}
export function Separator({ className }: { className?: string }) {
  return <div className={cn("h-px bg-line", className)} />;
}
