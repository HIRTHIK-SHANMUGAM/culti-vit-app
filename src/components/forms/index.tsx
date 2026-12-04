"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm, type FieldValues, type Path, type DefaultValues } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import { Button, Dialog, Field, Input, NativeSelect, Switch, Textarea } from "@/components/ui";
import type { ActionResult } from "@/server/action";
import { cn } from "@/lib/utils";

type Act<I, T> = (input: I) => Promise<ActionResult<T>>;

/** Calls a server action, shows a toast and refreshes server components. */
export function useAction<I, T>(action: Act<I, T>, opts: { onSuccess?: (data: T) => void; successMessage?: string; silent?: boolean } = {}) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const run = React.useCallback(
    (input: I) =>
      new Promise<ActionResult<T>>((resolve) => {
        setError(null);
        start(async () => {
          const res = await action(input);
          if (res.ok) {
            if (!opts.silent) toast.success(res.message ?? opts.successMessage ?? "Saved");
            opts.onSuccess?.(res.data);
            router.refresh();
          } else {
            setError(res.error);
            toast.error(res.error);
          }
          resolve(res);
        });
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [action, router],
  );
  return { run, pending, error };
}

// ───────────────────────── Schema-driven form ─────────────────────────
export type FieldSpec<V> = {
  name: Path<V> & string;
  label: string;
  type?: "text" | "number" | "date" | "time" | "textarea" | "select" | "switch" | "email" | "tel" | "datetime-local";
  options?: { value: string; label: string }[];
  placeholder?: string;
  hint?: string;
  required?: boolean;
  span?: 1 | 2;
  step?: string;
  disabled?: boolean;
};

export function FormFields<V extends FieldValues>({ fields, form }: { fields: FieldSpec<V>[]; form: ReturnType<typeof useForm<V>> }) {
  const { register, formState, watch, setValue } = form;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {fields.map((f) => {
        const err = (formState.errors as Record<string, { message?: string }>)[f.name]?.message;
        const id = `f-${f.name}`;
        const common = { id, disabled: f.disabled, "aria-invalid": !!err, placeholder: f.placeholder };
        return (
          <Field key={f.name} label={f.label} required={f.required} error={err} hint={f.hint} htmlFor={id} className={cn(f.span === 2 || f.type === "textarea" ? "sm:col-span-2" : "")}>
            {f.type === "textarea" ? (
              <Textarea rows={3} {...common} {...register(f.name)} />
            ) : f.type === "select" ? (
              <NativeSelect {...common} {...register(f.name)}>
                <option value="">Select…</option>
                {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </NativeSelect>
            ) : f.type === "switch" ? (
              <Switch id={id} checked={!!watch(f.name)} onCheckedChange={(v) => setValue(f.name, v as never, { shouldDirty: true })} />
            ) : (
              <Input type={f.type ?? "text"} step={f.step ?? (f.type === "number" ? "any" : undefined)} {...common} {...register(f.name, { valueAsNumber: f.type === "number" ? true : undefined })} />
            )}
          </Field>
        );
      })}
    </div>
  );
}

/**
 * Dialog with a react-hook-form + Zod validated form that submits to a server action.
 * The same Zod rules are re-checked on the server inside `runAction`.
 */
export function FormDialog<S extends z.ZodType<FieldValues>, T>({
  trigger, title, description, schema, fields, defaults, action, submitLabel = "Save", open: openProp, onOpenChange, onDone, size = "md", children, transform, confirmNote,
}: {
  trigger?: React.ReactNode; title: string; description?: React.ReactNode; schema: S; fields: FieldSpec<z.input<S> & FieldValues>[]; defaults?: Partial<z.input<S>>;
  action: Act<z.output<S>, T> | Act<never, T>; submitLabel?: string; open?: boolean; onOpenChange?: (v: boolean) => void; onDone?: (data: T) => void; size?: "sm" | "md" | "lg";
  children?: React.ReactNode; transform?: (v: z.output<S>) => unknown; confirmNote?: React.ReactNode;
}) {
  const [openState, setOpenState] = React.useState(false);
  const open = openProp ?? openState;
  const setOpen = onOpenChange ?? setOpenState;
  const form = useForm<z.input<S> & FieldValues, unknown, z.output<S>>({ resolver: zodResolver(schema as never) as never, defaultValues: defaults as DefaultValues<z.input<S> & FieldValues> });
  const { run, pending, error } = useAction(action as Act<unknown, T>, { onSuccess: (d) => { setOpen(false); form.reset(defaults as never); onDone?.(d); } });
  React.useEffect(() => { if (open) form.reset(defaults as never); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = form.handleSubmit(async (v) => {
    const res = await run(transform ? transform(v) : v);
    if (!res.ok && res.fieldErrors) for (const [k, m] of Object.entries(res.fieldErrors)) form.setError(k as never, { message: m });
  });
  return (
    <Dialog open={open} onOpenChange={setOpen} trigger={trigger} title={title} description={description} size={size}
      footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={submit} loading={pending}>{submitLabel}</Button></>}>
      <form onSubmit={submit} noValidate>
        <FormFields fields={fields as never} form={form as never} />
        {children}
        {confirmNote && <div className="mt-4 rounded-lg border border-line bg-surface-2 px-3 py-2 text-[12px] text-ink-2">{confirmNote}</div>}
        {error && <div role="alert" className="mt-4 flex items-start gap-2 rounded-lg border border-bad/20 bg-bad-bg px-3 py-2 text-[12.5px] text-bad"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" />{error}</div>}
        <button type="submit" className="hidden" />
      </form>
    </Dialog>
  );
}

/** Confirmation dialog for consequential actions; optional typed phrase and reason field. */
export function ConfirmButton<T>({
  children, title, description, action, input, variant = "primary", size = "sm", confirmLabel = "Confirm", requireReason, reasonLabel = "Reason", phrase, disabled, icon, danger,
}: {
  children: React.ReactNode; title: string; description?: React.ReactNode; action: Act<never, T>; input: Record<string, unknown> | (() => Record<string, unknown>);
  variant?: "primary" | "secondary" | "ghost" | "danger" | "outlineDanger" | "dark"; size?: "sm" | "md"; confirmLabel?: string; requireReason?: boolean; reasonLabel?: string; phrase?: string; disabled?: boolean; icon?: React.ReactNode; danger?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [typed, setTyped] = React.useState("");
  const { run, pending, error } = useAction(action as Act<unknown, T>, { onSuccess: () => setOpen(false) });
  const ok = (!requireReason || reason.trim().length >= 5) && (!phrase || typed === phrase);
  return (
    <>
      <Button variant={variant} size={size} onClick={() => { setReason(""); setTyped(""); setOpen(true); }} disabled={disabled}>{icon}{children}</Button>
      <Dialog open={open} onOpenChange={setOpen} title={title} description={description} size="sm"
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button variant={danger ? "danger" : "primary"} loading={pending} disabled={!ok} onClick={() => run({ ...(typeof input === "function" ? input() : input), ...(requireReason ? { reason, notes: reason } : {}) })}>{confirmLabel}</Button></>}>
        <div className="space-y-3">
          {requireReason && (
            <Field label={reasonLabel} required hint="At least 5 characters. Recorded in the audit log.">
              <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
            </Field>
          )}
          {phrase && (
            <Field label={`Type "${phrase}" to confirm`} required>
              <Input value={typed} onChange={(e) => setTyped(e.target.value)} />
            </Field>
          )}
          {!requireReason && !phrase && <p className="text-[13px] text-ink-2">This action is recorded in the audit log.</p>}
          {error && <div role="alert" className="flex items-start gap-2 rounded-lg border border-bad/20 bg-bad-bg px-3 py-2 text-[12.5px] text-bad"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" />{error}</div>}
        </div>
      </Dialog>
    </>
  );
}

/** Small inline action button without a dialog. */
export function ActionButton<T>({ action, input, children, variant = "secondary", size = "sm", disabled }: { action: Act<never, T>; input: Record<string, unknown>; children: React.ReactNode; variant?: "primary" | "secondary" | "ghost" | "dark"; size?: "sm" | "md"; disabled?: boolean }) {
  const { run, pending } = useAction(action as Act<unknown, T>);
  return <Button variant={variant} size={size} loading={pending} disabled={disabled} onClick={(e) => { e.stopPropagation(); run(input); }}>{children}</Button>;
}
