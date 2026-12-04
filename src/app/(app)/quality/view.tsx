"use client";
import Link from "next/link";
import { Scale, ShieldCheck, Droplets, Ban } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { DataTable, IdCell, Kpi, PageHeader, StatusBadge } from "@/components/data";
import { useTabParam } from "@/components/data/range-filter";
import { fmt } from "@/lib/utils";

type W = { id: string; receiptNo: string; farmerId: string; farmer: string; material: string; completedAt: string; grossKg: number; tareKg: number; netKg: number; acceptedKg: number; rejectedKg: number; moisturePct: number | null; quality: string; confirmed: boolean; expectedQtyKg: number };
type I = { id: string; collectionId: string | null; material: string; result: string; inspector: string; inspectedAt: string; notes: string | null; params: string; failed: number };

export function QualityView({ weighments, inspections }: { weighments: W[]; inspections: I[] }) {
  const [tab, setTab] = useTabParam("weighment");
  const net = weighments.reduce((a, w) => a + w.netKg, 0);
  const rej = weighments.reduce((a, w) => a + w.rejectedKg, 0);
  const moist = weighments.filter((w) => w.moisturePct != null);
  const avgMoist = moist.length ? moist.reduce((a, w) => a + (w.moisturePct ?? 0), 0) / moist.length : null;
  const failed = inspections.filter((i) => i.result === "fail").length;
  return (
    <>
      <PageHeader title="Quality & Weighment" description="Weighbridge records, moisture checks and quality inspections captured at collection." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Net weighed" value={net} format="kg" icon={<Scale />} hint={`${weighments.length} weighments`} />
        <Kpi label="Rejected" value={rej} format="kg" icon={<Ban />} tone={rej > 0 ? "warn" : undefined} hint={`${net ? ((rej / net) * 100).toFixed(1) : 0}% of net`} />
        <Kpi label="Avg moisture" value={avgMoist} format="pct" icon={<Droplets />} hint="Across recorded readings" />
        <Kpi label="Failed inspections" value={failed} icon={<ShieldCheck />} tone={failed ? "bad" : undefined} hint={`${inspections.length} inspections`} />
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList><TabsTrigger value="weighment" count={weighments.length}>Weighment</TabsTrigger><TabsTrigger value="inspections" count={inspections.length}>Inspections</TabsTrigger></TabsList>
        <TabsContent value="weighment">
          <DataTable rows={weighments} rowKey={(r) => r.id} exportName="weighments" rowHref={(r) => `/collections/${r.id}`} initialSort={{ key: "completedAt", dir: "desc" }} searchKeys={["farmer", "receiptNo", "id"]}
            filters={[{ key: "quality", label: "Quality", get: (r) => r.quality, options: ["accepted", "partial", "rejected"].map((v) => ({ value: v, label: fmt.label(v) })) }]}
            columns={[
              { key: "receiptNo", header: "Receipt", cell: (r) => <IdCell id={r.receiptNo} href={`/collections/${r.id}`} /> }, { key: "farmer", header: "Farmer", cell: (r) => <Link className="hover:underline" href={`/farmers/${r.farmerId}`} onClick={(e) => e.stopPropagation()}>{r.farmer}</Link> },
              { key: "material", header: "Material" }, { key: "completedAt", header: "Weighed", cell: (r) => fmt.dateTime(r.completedAt) },
              { key: "grossKg", header: "Gross", align: "right", cell: (r) => fmt.kg(r.grossKg), hideOnMobile: true }, { key: "tareKg", header: "Tare", align: "right", cell: (r) => fmt.kg(r.tareKg), hideOnMobile: true },
              { key: "netKg", header: "Net", align: "right", cell: (r) => fmt.kg(r.netKg) }, { key: "acceptedKg", header: "Accepted", align: "right", cell: (r) => fmt.kg(r.acceptedKg) }, { key: "rejectedKg", header: "Rejected", align: "right", cell: (r) => (r.rejectedKg ? <span className="text-bad">{fmt.kg(r.rejectedKg)}</span> : "—") },
              { key: "moisturePct", header: "Moisture", align: "right", cell: (r) => (r.moisturePct == null ? "—" : `${r.moisturePct}%`) }, { key: "quality", header: "Quality", cell: (r) => <StatusBadge status={r.quality} /> }]} />
        </TabsContent>
        <TabsContent value="inspections">
          <DataTable rows={inspections} rowKey={(r) => r.id} exportName="inspections" initialSort={{ key: "inspectedAt", dir: "desc" }} searchKeys={["material", "inspector", "params"]}
            filters={[{ key: "result", label: "Result", get: (r) => r.result, options: ["pass", "conditional", "fail"].map((v) => ({ value: v, label: fmt.label(v) })) }]}
            columns={[
              { key: "id", header: "ID", cell: (r) => <IdCell id={r.id} /> }, { key: "collectionId", header: "Collection", cell: (r) => (r.collectionId ? <Link className="font-mono text-[12px] hover:underline" href={`/collections/${r.collectionId}`}>{r.collectionId}</Link> : "—") },
              { key: "material", header: "Material" }, { key: "params", header: "Parameters", cell: (r) => <span className="line-clamp-2 max-w-md text-[12px]">{r.params}</span> },
              { key: "inspector", header: "Inspector" }, { key: "inspectedAt", header: "Date", cell: (r) => fmt.dateTime(r.inspectedAt) }, { key: "result", header: "Result", cell: (r) => <StatusBadge status={r.result} /> }]} />
        </TabsContent>
      </Tabs>
    </>
  );
}
