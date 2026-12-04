import Link from "next/link";
import { requirePage } from "@/server/auth";
import { dashboardData, parseRange, RANGES } from "@/server/queries/metrics";
import { PageHeader } from "@/components/data";
import { RangeFilter } from "@/components/data/range-filter";
import { DashboardView } from "./view";

export const metadata = { title: "Command Center · FibreFlow" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requirePage("dashboard:view");
  const sp = await searchParams;
  const range = parseRange(sp.range);
  const data = dashboardData(range);
  const hour = new Date().getUTCHours() + 5.5;
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return (
    <>
      <PageHeader
        eyebrow={<><span className="size-1.5 rounded-full bg-emerald animate-pulse" /> Command Center · Live demo dataset</>}
        title={`${greet}, ${user.name.split(" ")[0]}`}
        description={<>Biomass-to-revenue overview for the selected period. Figures are computed from recorded transactions using shared business rules. <Link href="/agents/ask" className="font-medium text-emerald-strong hover:underline">Ask FibreFlow</Link> for a narrative brief.</>}
        actions={<RangeFilter value={range.key} options={RANGES.map((r) => ({ value: r.value, label: r.label }))} />}
      />
      <DashboardView data={data} range={range} role={user.role} />
    </>
  );
}
