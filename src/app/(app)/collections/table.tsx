"use client";
import Link from "next/link";
import { Badge } from "@/components/ui";
import { DataTable, IdCell, StatusBadge } from "@/components/data";
import { fmt } from "@/lib/utils";

type Row = { id: string; receiptNo: string; farmerId: string; farmerName: string; village: string; material: string; operator: string; orderId: string; completedAt: string; expectedQtyKg: number; netKg: number; acceptedKg: number; rejectedKg: number; moisturePct: number | null; qualityStatus: string; farmerConfirmed: boolean; deviationPct: number; value: number };

export function CollectionsTable({ rows }: { rows: Row[] }) {
  return (
    <DataTable rows={rows} rowKey={(r) => r.id} rowHref={(r) => `/collections/${r.id}`} exportName="collections" initialSort={{ key: "completedAt", dir: "desc" }} searchKeys={["id", "receiptNo", "farmerName", "village", "orderId", "operator"]}
      filters={[
        { key: "q", label: "Quality", options: ["accepted", "partial", "rejected"].map((v) => ({ value: v, label: fmt.label(v) })), get: (r) => r.qualityStatus },
        { key: "c", label: "Confirmation", options: [{ value: "yes", label: "Confirmed" }, { value: "no", label: "Missing" }], get: (r) => (r.farmerConfirmed ? "yes" : "no") },
        { key: "m", label: "Material", options: [...new Set(rows.map((r) => r.material))].map((m) => ({ value: m, label: m })), get: (r) => r.material },
      ]}
      columns={[
        { key: "id", header: "Collection", cell: (r) => <div><IdCell id={r.id} href={`/collections/${r.id}`} /><div className="font-mono text-[10.5px] text-ink-3">{r.receiptNo}</div></div> },
        { key: "farmerName", header: "Farmer", cell: (r) => <div><Link href={`/farmers/${r.farmerId}`} onClick={(e) => e.stopPropagation()} className="font-medium text-ink hover:underline">{r.farmerName}</Link><div className="text-[11px] text-ink-3">{r.village}</div></div> },
        { key: "material", header: "Material", hideOnMobile: true }, { key: "completedAt", header: "Date", cell: (r) => fmt.date(r.completedAt) },
        { key: "expectedQtyKg", header: "Expected", align: "right", cell: (r) => fmt.kg(r.expectedQtyKg), hideOnMobile: true },
        { key: "netKg", header: "Net", align: "right", cell: (r) => <span>{fmt.kg(r.netKg)}{Math.abs(r.deviationPct) > 15 && <Badge tone="bad" className="ml-1">{r.deviationPct > 0 ? "+" : ""}{r.deviationPct}%</Badge>}</span> },
        { key: "acceptedKg", header: "Accepted", align: "right", cell: (r) => fmt.kg(r.acceptedKg) }, { key: "moisturePct", header: "Moisture", align: "right", cell: (r) => fmt.pct(r.moisturePct) },
        { key: "qualityStatus", header: "Quality", cell: (r) => <StatusBadge status={r.qualityStatus} /> }, { key: "value", header: "Value", align: "right", cell: (r) => fmt.inr(r.value) },
        { key: "farmerConfirmed", header: "Farmer", value: (r) => (r.farmerConfirmed ? "Confirmed" : "Missing"), cell: (r) => r.farmerConfirmed ? <Badge tone="ok">Confirmed</Badge> : <Badge tone="warn">Missing</Badge> },
        { key: "operator", header: "Operator", hideOnMobile: true },
      ]} />
  );
}
