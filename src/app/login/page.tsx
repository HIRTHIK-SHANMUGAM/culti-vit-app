import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/auth";
import { LogoMark, Wordmark } from "@/components/shell/logo";
import { LoginForm } from "./login-form";
import { FlowVisual } from "./flow-visual";

export const metadata: Metadata = { title: "Sign in · FibreFlow" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getSessionUser()) redirect("/dashboard");
  const sp = await searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") ? sp.next : "/dashboard";
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden overflow-hidden bg-forest-950 text-white lg:flex lg:flex-col">
        <div className="bg-grid absolute inset-0 opacity-60" />
        <div className="absolute -left-40 top-1/3 size-[520px] rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="relative flex items-center gap-2.5 px-12 pt-10">
          <LogoMark />
          <Wordmark dark />
          <span className="ml-2 rounded border border-white/15 px-1.5 py-px font-mono text-[10px] tracking-wider text-white/50">ADMIN CONSOLE</span>
        </div>
        <div className="relative mt-auto px-12 pb-6">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-emerald-300/80">Biomass operations intelligence</p>
          <h1 className="mt-3 max-w-lg text-[34px] font-semibold leading-[1.1] tracking-tight">
            From farm residue to finished product — <span className="bg-gradient-to-r from-emerald-300 to-emerald-500 bg-clip-text text-transparent">every kilogram traced.</span>
          </h1>
          <p className="mt-4 max-w-md text-[14px] leading-relaxed text-white/60">
            Farmers, land, procurement, field dispatch, machines, production, sales and finance — supervised by an AI workforce, approved by you.
          </p>
        </div>
        <div className="relative px-12 pb-12">
          <FlowVisual />
        </div>
      </section>
      <section className="flex flex-col items-center justify-center bg-bg px-6 py-10">
        <div className="mb-8 flex items-center gap-2 lg:hidden">
          <LogoMark />
          <Wordmark />
        </div>
        <LoginForm next={next} />
        <p className="mt-8 max-w-sm text-center text-[11.5px] leading-relaxed text-ink-3">
          Local demonstration build. All farmer, land-registry, sensor and AI data shown is simulated and labelled as such. No external services are connected.
        </p>
      </section>
    </main>
  );
}
