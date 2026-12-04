"use client";
import { Package, Plus } from "lucide-react";
import { Button } from "@/components/ui";
import { DataTable, IdCell, PageHeader, StatusBadge } from "@/components/data";
import { FormDialog } from "@/components/forms";
import { ProductSchema } from "@/lib/schemas";
import { fmt } from "@/lib/utils";
import { createProductAction } from "@/server/actions/ops";
import type * as S from "@/db/schema";

type P = typeof S.products.$inferSelect & { produced: number; stock: number; costPerUnit: number | null; marginPct: number | null; batches: number };
export const productFields = [
  { name: "name", label: "Product name", required: true }, { name: "category", label: "Category", required: true, placeholder: "Fuel / Fibre / Board" }, { name: "unit", label: "Unit", required: true, placeholder: "kg" },
  { name: "targetPrice", label: "Target price (₹ / unit)", type: "number", required: true, step: "0.01" }, { name: "expectedYieldPct", label: "Expected yield (%)", type: "number" }, { name: "machineType", label: "Machine type", placeholder: "Pelletiser" },
  { name: "productionMethod", label: "Production method" }, { name: "status", label: "Status", type: "select", options: ["active", "planned", "discontinued"].map((v) => ({ value: v, label: fmt.label(v) })) }, { name: "description", label: "Description", type: "textarea" },
] as const;

export function ProductsView({ products, canWrite }: { products: P[]; canWrite: boolean }) {
  return (
    <>
      <PageHeader title="Product Management" description="Biomass-derived products, expected yields and target prices. Open a product for lot-level traceability."
        actions={canWrite && <FormDialog title="New product" schema={ProductSchema} action={createProductAction} trigger={<Button><Plus /> New product</Button>} defaults={{ status: "active" }} fields={productFields.map((f) => ({ ...f }))} />} />
      <DataTable rows={products} rowKey={(r) => r.id} exportName="products" rowHref={(r) => `/products/${r.id}`} searchKeys={["name", "category", "id"]}
        filters={[{ key: "status", label: "Status", get: (r) => r.status, options: ["active", "planned", "discontinued"].map((v) => ({ value: v, label: fmt.label(v) })) }]}
        columns={[{ key: "id", header: "ID", cell: (r) => <IdCell id={r.id} /> }, { key: "name", header: "Product", cell: (r) => <span className="flex items-center gap-2 font-medium"><Package className="size-4 text-emerald-strong" />{r.name}</span> }, { key: "category", header: "Category" },
          { key: "unit", header: "Unit" }, { key: "targetPrice", header: "Target price", align: "right", cell: (r) => fmt.inr2(r.targetPrice) }, { key: "costPerUnit", header: "Avg cost / unit", align: "right", cell: (r) => (r.costPerUnit == null ? "—" : fmt.inr2(r.costPerUnit)) },
          { key: "marginPct", header: "Margin", align: "right", cell: (r) => (r.marginPct == null ? "—" : `${r.marginPct}%`) }, { key: "produced", header: "Produced", align: "right", cell: (r) => fmt.num(r.produced) }, { key: "stock", header: "In stock", align: "right", cell: (r) => fmt.num(r.stock) }, { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> }]} />
    </>
  );
}
