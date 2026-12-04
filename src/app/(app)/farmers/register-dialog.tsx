"use client";
import * as React from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, UserPlus, Search } from "lucide-react";
import Link from "next/link";
import { Button, Dialog, Field, Input, NativeSelect, Switch, Textarea } from "@/components/ui";
import { FarmerSchema } from "@/lib/schemas";
import { GEO } from "@/lib/geo";
import { checkDuplicateAction, createFarmerAction } from "@/server/actions/ops";

type In = z.input<typeof FarmerSchema>;
type Dup = { id: string; fullName: string; reason: string; village?: string };

/** Farmer registration with cascading location fields and live duplicate detection (phone / email). */
export function RegisterFarmerDialog() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [dups, setDups] = React.useState<Dup[]>([]);
  const [pending, start] = React.useTransition();
  const form = useForm<In>({ resolver: zodResolver(FarmerSchema) as never, defaultValues: { state: "Tamil Nadu", district: "", taluk: "", village: "", accountStatus: "active", registrationSource: "admin", allowDuplicate: false } });
  const { register, setValue, control, formState: { errors } } = form;
  const district = useWatch({ control, name: "district" }), taluk = useWatch({ control, name: "taluk" }), allowDuplicate = useWatch({ control, name: "allowDuplicate" });
  const d = GEO.districts.find((x) => x.name === district);
  const t = d?.taluks.find((x) => x.name === taluk);
  const check = async () => {
    const phone = form.getValues("phone"); const email = form.getValues("email");
    if (!phone || phone.length < 10) return setDups([]);
    const r = await checkDuplicateAction({ phone, email: email || null });
    if (r.ok) setDups(r.data as Dup[]);
  };
  const submit = form.handleSubmit((v) => start(async () => {
    const r = await createFarmerAction(v);
    if (r.ok) { toast.success(r.message ?? "Saved"); setOpen(false); form.reset(); setDups([]); const id = (r.data as { id: string }).id; router.push(`/farmers/${id}`); }
    else toast.error(r.error);
  }));
  return (
    <Dialog open={open} onOpenChange={setOpen} size="lg" title="Register farmer" description="Creates a farmer account. Land can be linked from the profile after registration."
      trigger={<Button><UserPlus /> Register farmer</Button>}
      footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={submit} loading={pending} disabled={dups.length > 0 && !allowDuplicate}>Register farmer</Button></>}>
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
        <Field label="Full name" required error={errors.fullName?.message} htmlFor="fn"><Input id="fn" {...register("fullName")} /></Field>
        <Field label="Mobile number" required error={errors.phone?.message} hint="Checked against existing farmers" htmlFor="ph"><Input id="ph" inputMode="tel" placeholder="+91 98xxx xxxxx" {...register("phone", { onBlur: check })} /></Field>
        <Field label="Email" error={errors.email?.message as string | undefined} htmlFor="em"><Input id="em" type="email" {...register("email", { onBlur: check })} /></Field>
        <Field label="Registration source" htmlFor="src"><NativeSelect id="src" {...register("registrationSource")}><option value="admin">Administrator</option><option value="field_team">Field team</option><option value="ai_call">AI call (simulated)</option><option value="mobile_app">Mobile app</option></NativeSelect></Field>
        <Field label="District" required error={errors.district?.message} htmlFor="di"><NativeSelect id="di" {...register("district", { onChange: () => { setValue("taluk", ""); setValue("village", ""); } })}><option value="">Select…</option>{GEO.districts.map((x) => <option key={x.name}>{x.name}</option>)}</NativeSelect></Field>
        <Field label="Taluk" required error={errors.taluk?.message} htmlFor="ta"><NativeSelect id="ta" disabled={!d} {...register("taluk", { onChange: () => setValue("village", "") })}><option value="">Select…</option>{d?.taluks.map((x) => <option key={x.name}>{x.name}</option>)}</NativeSelect></Field>
        <Field label="Village" required error={errors.village?.message} htmlFor="vi"><NativeSelect id="vi" disabled={!t} {...register("village")}><option value="">Select…</option>{t?.villages.map((x) => <option key={x.name}>{x.name}</option>)}</NativeSelect></Field>
        <Field label="Account status" htmlFor="as"><NativeSelect id="as" {...register("accountStatus")}><option value="active">Active</option><option value="pending">Pending</option><option value="inactive">Inactive</option></NativeSelect></Field>
        <Field label="Address" className="sm:col-span-2" htmlFor="ad"><Input id="ad" {...register("address")} /></Field>
        <Field label="Notes" className="sm:col-span-2" htmlFor="no"><Textarea id="no" rows={2} {...register("notes")} /></Field>
        {dups.length > 0 && (
          <div role="alert" className="sm:col-span-2 rounded-lg border border-warn/30 bg-warn-bg p-3 text-[12.5px] text-warn">
            <div className="flex items-center gap-2 font-medium"><AlertTriangle className="size-4" /> Possible duplicate account{dups.length > 1 ? "s" : ""}</div>
            <ul className="mt-1.5 space-y-0.5 text-ink-2">
              {dups.map((x) => <li key={x.id}><Link href={`/farmers/${x.id}`} className="font-mono font-medium text-ink hover:underline" target="_blank">{x.id}</Link> {x.fullName} — {x.reason}</li>)}
            </ul>
            <label className="mt-2.5 flex items-center gap-2 text-ink-2"><Switch checked={!!allowDuplicate} onCheckedChange={(v) => setValue("allowDuplicate", v)} /> Register anyway — a duplicate-review exception will be raised (records are never merged automatically)</label>
          </div>
        )}
        <button type="submit" hidden />
      </form>
      <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-ink-3"><Search className="size-3" /> Duplicate check runs when you leave the phone or email field.</p>
    </Dialog>
  );
}
