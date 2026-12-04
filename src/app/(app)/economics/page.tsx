import { requirePage } from "@/server/auth";
import { parseRange, productEconomics, RANGES } from "@/server/queries/metrics";
import { RangeFilter } from "@/components/data/range-filter";
import { PageHeader } from "@/components/data";
import { EconomicsView } from "./view";

export const metadata = { title: "Product Economics · FibreFlow" };

export default async function EconomicsPage({ searchParams }: PageProps<"/economics">) {
  await requirePage("economics:view");
  const sp = await searchParams;
  const range = parseRange(sp.range ?? "365d");
  const e = productEconomics(range);
  const { perProduct: _pp, ...sales } = e.sales;
  void _pp;
  return (
    <>
      <PageHeader title="Product Economics" description={`Production cost, revenue and margin per product · ${range.from} to ${range.to}`} actions={<RangeFilter value={range.key} options={RANGES.map((r) => ({ value: r.value, label: r.label }))} />} />
      <EconomicsView rows={e.rows} sales={sales} />
    </>
  );
}
