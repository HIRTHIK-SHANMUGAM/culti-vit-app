import { requirePage } from "@/server/auth";
import { dashboardData, parseRange, RANGES } from "@/server/queries/metrics";
import { RangeFilter } from "@/components/data/range-filter";
import { PageHeader } from "@/components/data";
import { AnalyticsView } from "./view";

export const metadata = { title: "Analytics & Reports · FibreFlow" };

export default async function AnalyticsPage({ searchParams }: PageProps<"/analytics">) {
  await requirePage("analytics:view");
  const sp = await searchParams;
  const range = parseRange(sp.range ?? "90d");
  const d = dashboardData(range);
  return (
    <>
      <PageHeader title="Analytics & Reports" description={`Trends and breakdowns · ${range.from} to ${range.to}. Every dataset can be exported as CSV.`} actions={<RangeFilter value={range.key} options={RANGES.map((r) => ({ value: r.value, label: r.label }))} />} />
      <AnalyticsView series={d.series} days={range.days} />
    </>
  );
}
