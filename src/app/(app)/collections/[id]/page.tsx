import { notFound } from "next/navigation";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { Receipt, ClipboardCheck, Boxes, AlertTriangle } from "lucide-react";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePage } from "@/server/auth";
import { can } from "@/lib/rbac";
import { fmt } from "@/lib/utils";
import { Badge, Card, CardBody, CardHeader, DemoTag } from "@/components/ui";
import { KV, PageHeader, StatusBadge } from "@/components/data";
import { ActionButton } from "@/components/forms";
import { confirmCollectionAction } from "@/server/actions/ops";
import { PrintButton } from "./print";
import { LogoMark } from "@/components/shell/logo";

export default async function CollectionPage({ params }: PageProps<"/collections/[id]">) {
  const user = await requirePage("dispatch:view");
  const { id } = await params;
  const db = getDb();
  const c = db.select().from(s.collectionRecords).where(eq(s.collectionRecords.id, id)).get();
  if (!c) notFound();
  const farmer = db.select().from(s.farmers).where(eq(s.farmers.id, c.farmerId)).get()!;
  const a = db.select().from(s.collectionAssignments).where(eq(s.collectionAssignments.id, c.assignmentId)).get()!;
  const op = a.operatorId ? db.select().from(s.operators).where(eq(s.operators.id, a.operatorId)).get() : null;
  const veh = a.vehicleId ? db.select().from(s.vehicles).where(eq(s.vehicles.id, a.vehicleId)).get() : null;
  const mat = db.select().from(s.materialTypes).where(eq(s.materialTypes.id, c.materialTypeId)).get()!;
  const insp = db.select().from(s.qualityInspections).where(eq(s.qualityInspections.collectionId, id)).get();
  const lot = db.select().from(s.inventoryLots).where(eq(s.inventoryLots.collectionId, id)).get();
  const ex = db.select().from(s.exceptions).where(eq(s.exceptions.relatedId, id)).all();
  const value = c.acceptedKg * c.agreedRate;
  return (
    <>
      <PageHeader eyebrow={<Link href="/collections">Collections</Link>} title={`Collection ${c.id}`} tags={<><StatusBadge status={c.qualityStatus} />{c.farmerConfirmed ? <Badge tone="ok">Farmer confirmed</Badge> : <Badge tone="warn">Confirmation missing</Badge>}</>}
        description={`${farmer.fullName} · ${mat.name} · ${fmt.dateTime(c.completedAt)}`}
        actions={<>{!c.farmerConfirmed && can(user.role, "dispatch:write") && <ActionButton action={confirmCollectionAction} input={{ id: c.id }} variant="primary">Record farmer confirmation</ActionButton>}<PrintButton /></>} />
      <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        <Card className="print-area overflow-hidden">
          <div className="flex items-center justify-between bg-forest-900 px-6 py-4 text-white">
            <div className="flex items-center gap-2.5"><LogoMark className="size-7" /><div><div className="text-[14px] font-semibold">FibreFlow · Collection receipt</div><div className="text-[11.5px] text-white/60">Processing Unit 1 (demo site)</div></div></div>
            <div className="text-right"><div className="font-mono text-[13px]">{c.receiptNo}</div><div className="text-[11px] text-white/60">{fmt.dateTime(c.completedAt)}</div></div>
          </div>
          <CardBody className="space-y-5 py-5">
            <div className="grid grid-cols-2 gap-5 text-[12.5px]">
              <div><div className="text-[11px] uppercase tracking-wide text-ink-3">Farmer</div><div className="mt-1 font-medium">{farmer.fullName}</div><div className="text-ink-3">{farmer.id} · {farmer.phone}</div><div className="text-ink-3">{farmer.village}, {farmer.district}</div></div>
              <div><div className="text-[11px] uppercase tracking-wide text-ink-3">Collected by</div><div className="mt-1 font-medium">{op?.name ?? "—"}</div><div className="text-ink-3">Vehicle {veh?.regNumber ?? "—"}</div><div className="text-ink-3">Order {c.orderId} · {a.id}</div></div>
            </div>
            <table className="w-full text-[12.5px]">
              <tbody>
                {[["Material", mat.name], ["Expected quantity", fmt.kg(c.expectedQtyKg)], ["Gross weight", fmt.kg(c.grossKg)], ["Tare weight", fmt.kg(c.tareKg)], ["Net weight", fmt.kg(c.netKg)], ["Rejected", fmt.kg(c.rejectedKg)], ["Moisture", fmt.pct(c.moisturePct)]].map(([k, v]) => (
                  <tr key={k} className="border-b border-dashed border-line"><td className="py-1.5 text-ink-3">{k}</td><td className="num py-1.5 text-right">{v}</td></tr>
                ))}
                <tr className="border-b border-line"><td className="py-2 font-semibold">Accepted quantity</td><td className="num py-2 text-right font-semibold">{fmt.kg(c.acceptedKg)}</td></tr>
                <tr><td className="py-1.5 text-ink-3">Agreed rate</td><td className="num py-1.5 text-right">{fmt.inr2(c.agreedRate)}/kg</td></tr>
                <tr><td className="py-2 text-[14px] font-semibold">Supply value credited</td><td className="num py-2 text-right text-[14px] font-semibold">{fmt.inr2(value)}</td></tr>
              </tbody>
            </table>
            <div className="grid grid-cols-2 gap-6 pt-4 text-[11.5px] text-ink-3">
              <div className="border-t border-line pt-2">Farmer confirmation: {c.farmerConfirmed ? "Confirmed" : "Pending"}</div>
              <div className="border-t border-line pt-2">Operator: {op?.name ?? "—"}</div>
            </div>
            <p className="text-[10.5px] text-ink-3">Payment is made separately and recorded in the farmer ledger. <DemoTag kind="DEMO DATA" /></p>
          </CardBody>
        </Card>
        <div className="space-y-5">
          <Card>
            <CardHeader title="Quality inspection" icon={<ClipboardCheck />} action={insp && <StatusBadge status={insp.result} />} />
            <CardBody>
              {insp ? (
                <>
                  <table className="w-full text-[12.5px]"><thead><tr className="text-left text-[11.5px] text-ink-3"><th className="pb-1 font-medium">Parameter</th><th className="pb-1 text-right font-medium">Value</th><th className="pb-1 text-right font-medium">Result</th></tr></thead>
                    <tbody>{insp.results.map((r) => <tr key={r.parameter} className="border-t border-line/70"><td className="py-1.5">{r.parameter}</td><td className="num py-1.5 text-right">{r.value ?? "—"} {r.unit}</td><td className="py-1.5 text-right">{r.pass == null ? <Badge>Not tested</Badge> : r.pass ? <Badge tone="ok">Pass</Badge> : <Badge tone="bad">Fail</Badge>}</td></tr>)}</tbody></table>
                  <p className="mt-2 text-[11.5px] text-ink-3">Inspector {insp.inspector} · {fmt.dateTime(insp.inspectedAt)}{insp.notes ? ` · ${insp.notes}` : ""}</p>
                </>
              ) : <p className="text-[12.5px] text-ink-3">No inspection recorded.</p>}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Inventory lot created" icon={<Boxes />} />
            <CardBody>{lot ? <KV items={[{ label: "Lot", value: <Link className="font-mono text-emerald-strong hover:underline" href={`/inventory?lot=${lot.id}`}>{lot.id}</Link> }, { label: "Received", value: fmt.kg(lot.receivedKg) }, { label: "Available", value: fmt.kg(lot.availableKg) }, { label: "Consumed", value: fmt.kg(lot.consumedKg) }, { label: "Unit cost", value: `${fmt.inr2(lot.unitCost)}/kg` }, { label: "Status", value: <StatusBadge status={lot.status} /> }]} /> : <p className="text-[12.5px] text-ink-3">No lot (fully rejected).</p>}</CardBody>
          </Card>
          {ex.length > 0 && (
            <Card>
              <CardHeader title="Exceptions raised" icon={<AlertTriangle />} />
              <CardBody className="space-y-2">{ex.map((e) => <Link key={e.id} href={`/exceptions/${e.id}`} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-[12.5px] hover:bg-surface-2"><span>{e.title}</span><StatusBadge status={e.status} /></Link>)}</CardBody>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
