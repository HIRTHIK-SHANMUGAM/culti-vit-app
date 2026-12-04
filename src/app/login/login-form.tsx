"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Eye, EyeOff, ArrowRight, ShieldCheck, Lock } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";
import { loginAction, demoLoginAction } from "@/server/actions/auth";
import { ROLES } from "@/lib/rbac";
import { cn } from "@/lib/utils";

const schema = z.object({ email: z.string().email("Enter a valid email address"), password: z.string().min(1, "Password is required"), remember: z.boolean() });
type Values = z.infer<typeof schema>;

const ROLE_HINT: Record<string, string> = {
  super_admin: "Full access, settings, users, audit",
  operations_manager: "Orders, farmers, dispatch, exceptions",
  procurement_manager: "Farmers, contracts, pricing, orders",
  field_ops_manager: "Operators, vehicles, collections",
  production_manager: "Machines, batches, inventory, maintenance",
  finance_manager: "Payments, expenses, revenue, costs",
  viewer: "Read-only dashboards",
};

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [show, setShow] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [demoRole, setDemoRole] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: "admin@fibreflow.demo", password: "", remember: true } });

  const onSubmit = (v: Values) =>
    start(async () => {
      setErr(null);
      const r = await loginAction(v);
      if (!r.ok) return setErr(r.error);
      router.replace(next);
    });
  const demo = (role: string) =>
    start(async () => {
      setDemoRole(role);
      const r = await demoLoginAction(role);
      if (!r.ok) return setErr(r.error);
      router.replace(next);
    });

  return (
    <div className="w-full max-w-[400px]">
      <h2 className="text-[22px] font-semibold tracking-tight">Sign in to the admin console</h2>
      <p className="mt-1 text-[13px] text-ink-3">Use your administrator credentials, or enter as a demo role below.</p>
      <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
        <Field label="Work email" error={errors.email?.message} htmlFor="email">
          <Input id="email" type="email" autoComplete="username" aria-invalid={!!errors.email} {...register("email")} />
        </Field>
        <Field label="Password" error={errors.password?.message} hint="Demo password: fibreflow-demo" htmlFor="password">
          <div className="relative">
            <Input id="password" type={show ? "text" : "password"} autoComplete="current-password" aria-invalid={!!errors.password} className="pr-10" {...register("password")} />
            <button type="button" onClick={() => setShow((x) => !x)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-3 hover:text-ink" aria-label={show ? "Hide password" : "Show password"}>
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </Field>
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-[12.5px] text-ink-2">
            <input type="checkbox" className="size-3.5 accent-emerald-600" {...register("remember")} /> Keep me signed in for 14 days
          </label>
          <span className="flex items-center gap-1 text-[11px] text-ink-3"><Lock className="size-3" /> HMAC-signed session</span>
        </div>
        {err && <div role="alert" className="rounded-lg border border-bad/20 bg-bad-bg px-3 py-2 text-[12.5px] text-bad">{err}</div>}
        <Button type="submit" variant="dark" size="lg" className="w-full" loading={pending && !demoRole}>
          Sign in <ArrowRight />
        </Button>
      </form>

      <div className="my-6 flex items-center gap-3 text-[11px] uppercase tracking-wider text-ink-3">
        <div className="h-px flex-1 bg-line" /> Demo roles <div className="h-px flex-1 bg-line" />
      </div>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {Object.entries(ROLES).map(([key, r]) => (
          <button key={key} data-role={key} onClick={() => demo(key)} disabled={pending} className={cn("group flex items-start gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-left transition hover:border-emerald/40 hover:bg-emerald-soft/40 disabled:opacity-60", demoRole === key && "border-emerald bg-emerald-soft")}>
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-emerald" />
            <span>
              <span className="block text-[12.5px] font-medium text-ink">{r.label}</span>
              <span className="block text-[11px] leading-snug text-ink-3">{ROLE_HINT[key]}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
