import Link from "next/link";
import { ShieldAlert } from "lucide-react";

export default async function Forbidden({ searchParams }: PageProps<"/forbidden">) {
  const sp = await searchParams;
  return (
    <main className="grid min-h-screen place-items-center bg-bg px-6">
      <div className="max-w-md text-center">
        <ShieldAlert className="mx-auto size-10 text-warn" />
        <h1 className="mt-4 text-xl font-semibold">You don&apos;t have access to this page</h1>
        <p className="mt-2 text-sm text-ink-3">Your current role lacks the <code className="rounded bg-sunken px-1 font-mono text-xs">{String(sp.need ?? "required")}</code> permission. Switch to a different demo role from the account menu.</p>
        <Link href="/dashboard" className="mt-6 inline-flex h-9 items-center rounded-lg bg-forest-900 px-4 text-sm font-medium text-white">Back to Command Center</Link>
      </div>
    </main>
  );
}
