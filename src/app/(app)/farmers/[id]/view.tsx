"use client";
import * as React from "react";
import Link from "next/link";
import { Phone, MapPin, Pencil, Plus, ShieldCheck, Sprout, Wallet, Link2, AlertTriangle, PhoneCall, Truck, FileSignature, ClipboardList, History, Map as MapIcon } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, DemoTag, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { DataTable, EmptyState, IdCell, KV, Kpi, PageHeader, StatusBadge, Timeline } from "@/components/data";
import { useTabParam } from "@/components/data/range-filter";
import { ActionButton, ConfirmButton, FormDialog } from "@/components/forms";
import { GeoMap } from "@/components/maps";
import { LandLinkDialog } from "@/components/domain/land-link";
import { fmt } from "@/lib/utils";
import * as V from "@/lib/schemas";
import { GEO } from "@/lib/geo";
import type * as S from "@/db/schema";
import {
  addCropAction, createFarmAction, recordFarmerPaymentAction, requestAdjustmentAction, setParcelVerificationAction, updateFarmerAction,
} from "@/server/actions/ops";

type Data = {
  farmer: typeof S.farmers.$inferSelect;
  farms: (typeof S.farms.$inferSelect)[];
  parcels: (typeof S.landParcels.$inferSelect)[];
  crops: (typeof S.cropRecords.$inferSelect & { material: string | null })[];
  calls: (typeof S.callRecords.$inferSelect)[];
  allocations: (typeof S.orderAllocations.$inferSelect & { orderStatus: string; material: string; requiredDate: string })[];
  collections: (typeof S.collectionRecords.$inferSelect & { material: string })[];
  ledger: (typeof S.farmerLedger.$inferSelect)[];
  payments: (typeof S.payments.$inferSelect)[];
  contracts: (typeof S.supplierContracts.$inferSelect & { material: string })[];
  audit: (typeof S.auditLogs.$inferSelect)[];
  exceptions: (typeof S.exceptions.$inferSelect)[];
  balance: { supplyCredits: number; adjustments: number; totalPayable: number; paid: number; pending: number; pendingAdjustments: number };
  duplicates: { id: string; fullName: string; reason: string }[];
};
type Perms = { write: boolean; land: boolean; verify: boolean; finance: boolean; contracts: boolean };

const PARCEL_COLOR: Record<string, string> = { admin_verified: "#0f9f6e", mock_registry_match: "#257de0", pending_verification: "#f2a600", farmer_declared: "#8e9a94", match_not_found: "#c2312d" };

export function FarmerProfile({ data, materials, perms }: { data: Data; materials: { value: string; label: string }[]; perms: Perms }) {
  const f = data.farmer;
  const [tab, setTab] = useTabParam("overview");
  const totalLand = data.parcels.reduce((a, p) => a + (p.registryAreaAcres ?? p.declaredAreaAcres ?? 0), 0);
  const supplied = data.collections.reduce((a, c) => a + c.acceptedKg, 0);
  const farmOpts = data.farms.map((x) => ({ value: x.id, label: `${x.name} (${x.id})` }));
  const parcelOpts = data.parcels.map((p) => ({ value: p.id, label: `${p.surveyNumber}${p.subdivision ? "/" + p.subdivision : ""} · ${p.village}` }));
  const districtOf = GEO.districts.find((d) => d.name === f.district);

  return (
    <>
      <PageHeader
        eyebrow={<Link href="/farmers" className="hover:text-ink">Farmers</Link>}
        title={f.fullName}
        tags={<><StatusBadge status={f.accountStatus} /><StatusBadge status={f.verificationStatus} />{f.isDemo && <DemoTag kind="DEMO DATA" />}</>}
        description={<span className="inline-flex flex-wrap items-center gap-x-4 gap-y-1"><span className="font-mono">{f.id}</span><span className="inline-flex items-center gap-1"><Phone className="size-3" />{f.phone}</span><span className="inline-flex items-center gap-1"><MapPin className="size-3" />{f.village}, {f.taluk}, {f.district}</span><span>Registered {fmt.date(f.registeredAt)} via {fmt.label(f.registrationSource)}</span></span>}
        actions={perms.write && (
          <FormDialog title="Edit farmer" schema={V.FarmerUpdateSchema} action={updateFarmerAction} trigger={<Button variant="secondary"><Pencil /> Edit</Button>}
            defaults={{ id: f.id, fullName: f.fullName, phone: f.phone, email: f.email ?? "", address: f.address ?? "", state: f.state, district: f.district, taluk: f.taluk, village: f.village, accountStatus: f.accountStatus as "active", notes: f.notes ?? "" }}
            fields={[
              { name: "fullName", label: "Full name", required: true }, { name: "phone", label: "Phone", required: true }, { name: "email", label: "Email", type: "email" },
              { name: "accountStatus", label: "Account status", type: "select", options: ["active", "pending", "inactive", "suspended"].map((v) => ({ value: v, label: fmt.label(v) })) },
              { name: "taluk", label: "Taluk", type: "select", options: (districtOf?.taluks ?? []).map((t) => ({ value: t.name, label: t.name })) },
              { name: "village", label: "Village", type: "select", options: (districtOf?.taluks ?? []).flatMap((t) => t.villages).map((v) => ({ value: v.name, label: v.name })) },
              { name: "address", label: "Address", span: 2 }, { name: "notes", label: "Notes", type: "textarea" },
            ]} />
        )}
      />

      {data.duplicates.length > 0 && (
        <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl border border-warn/30 bg-warn-bg px-4 py-3 text-[12.5px] text-warn">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div>Possible duplicate: {data.duplicates.map((d, i) => <span key={d.id}>{i > 0 && ", "}<Link className="font-mono font-medium underline" href={`/farmers/${d.id}`}>{d.id}</Link> {d.fullName} ({d.reason.toLowerCase()})</span>)}. Records are never merged automatically — review in the <Link href="/exceptions" className="underline">Exception Center</Link>.</div>
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Land" value={totalLand} format="acres" icon={<MapIcon />} hint={`${data.parcels.length} parcel(s) · ${data.parcels.filter((p) => p.verificationStatus === "admin_verified").length} verified`} />
        <Kpi label="Biomass supplied" value={supplied} format="t" icon={<Truck />} hint={`${data.collections.length} collections`} />
        <Kpi label="Total payable" value={data.balance.totalPayable} format="inr" icon={<Wallet />} hint={`${fmt.inr(data.balance.paid)} paid`} />
        <Kpi label="Pending payment" value={data.balance.pending} format="inr" icon={<Wallet />} tone={data.balance.pending > 0 ? "warn" : undefined} hint={data.balance.pendingAdjustments ? `${fmt.inr(data.balance.pendingAdjustments)} adjustments awaiting approval` : "No pending adjustments"} />
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="land" count={data.parcels.length}>Land</TabsTrigger>
          <TabsTrigger value="crops" count={data.crops.length}>Crops</TabsTrigger>
          <TabsTrigger value="calls" count={data.calls.length}>Calls</TabsTrigger>
          <TabsTrigger value="orders" count={data.allocations.length}>Orders</TabsTrigger>
          <TabsTrigger value="collections" count={data.collections.length}>Collections</TabsTrigger>
          <TabsTrigger value="finance">Finance</TabsTrigger>
          <TabsTrigger value="contracts" count={data.contracts.length}>Contracts</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
            <Card>
              <CardHeader title="Profile" icon={<ShieldCheck />} />
              <CardBody>
                <KV items={[
                  { label: "Farmer ID", value: f.id, mono: true }, { label: "Phone", value: f.phone }, { label: "Email", value: f.email ?? "—" }, { label: "Address", value: f.address ?? "—" },
                  { label: "Village", value: f.village }, { label: "Taluk / District", value: `${f.taluk}, ${f.district}` }, { label: "State", value: f.state },
                  { label: "Registration source", value: fmt.label(f.registrationSource) }, { label: "Account status", value: <StatusBadge status={f.accountStatus} /> }, { label: "Verification", value: <StatusBadge status={f.verificationStatus} /> },
                  { label: "Farms", value: data.farms.map((x) => x.name).join(", ") || "—" }, { label: "Open exceptions", value: data.exceptions.filter((e) => !["resolved", "closed"].includes(e.status)).length },
                ]} />
                {f.notes && <p className="mt-4 rounded-lg bg-surface-2 p-3 text-[12.5px] text-ink-2">{f.notes}</p>}
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Land map" description="Parcel boundaries coloured by verification status" icon={<MapIcon />} />
              <CardBody>
                {data.parcels.some((p) => p.boundary) || data.farms.length ? (
                  <GeoMap height={300}
                    layers={{
                      polygons: data.parcels.filter((p) => p.boundary).map((p) => ({ id: p.id, positions: p.boundary!, color: PARCEL_COLOR[p.verificationStatus], label: `${p.surveyNumber}${p.subdivision ? "/" + p.subdivision : ""} · ${fmt.label(p.verificationStatus)}` })),
                      markers: data.farms.map((x) => ({ id: x.id, lat: x.lat, lng: x.lng, label: x.name, color: "#0a1f17" })),
                    }}
                    legend={Object.entries(PARCEL_COLOR).map(([k, c]) => ({ label: fmt.label(k), color: c, shape: "area" as const }))} />
                ) : <EmptyState title="No land linked yet" description="Use the Land tab to identify and link parcels." />}
              </CardBody>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="land">
          <div className="mb-3 flex flex-wrap justify-end gap-2">
            {perms.write && (
              <FormDialog title="Add farm" schema={V.FarmSchema} action={createFarmAction} trigger={<Button variant="secondary"><Plus /> Add farm</Button>}
                defaults={{ farmerId: f.id, village: f.village }}
                fields={[{ name: "name", label: "Farm name", required: true }, { name: "village", label: "Village", type: "select", options: (districtOf?.taluks ?? []).flatMap((t) => t.villages).map((v) => ({ value: v.name, label: v.name })) }, { name: "totalAreaAcres", label: "Total area (acres)", type: "number", required: true }, { name: "cultivatedAreaAcres", label: "Cultivated area (acres)", type: "number", required: true }]} />
            )}
            {perms.land && <LandLinkDialog farmerId={f.id} farmerName={f.fullName} farms={farmOpts} defaults={{ district: f.district, taluk: f.taluk, village: f.village }} trigger={<Button><Link2 /> Identify & link land</Button>} />}
          </div>
          {data.parcels.length === 0 ? <EmptyState title="No land parcels" description="Link land from the mock registry, or save a farmer declaration." /> : (
            <div className="grid gap-4 md:grid-cols-2">
              {data.parcels.map((p) => {
                const diff = p.registryAreaAcres && p.declaredAreaAcres ? (p.declaredAreaAcres - p.registryAreaAcres) / p.registryAreaAcres : null;
                return (
                  <Card key={p.id}>
                    <CardHeader title={`Survey ${p.surveyNumber}${p.subdivision ? "/" + p.subdivision : ""}`} description={`${p.village}, ${p.taluk} · ${p.id}`} action={<StatusBadge status={p.verificationStatus} />} />
                    <CardBody className="space-y-4">
                      <KV cols={3} items={[
                        { label: "Registry area", value: fmt.acres(p.registryAreaAcres), tip: "From the simulated (mock) land registry" },
                        { label: "Declared area", value: fmt.acres(p.declaredAreaAcres) },
                        { label: "Cultivated", value: fmt.acres(p.cultivatedAreaAcres) },
                        { label: "Landholder (registry)", value: p.landholderName ?? "—" },
                        { label: "Data source", value: fmt.label(p.dataSource) },
                        { label: "Farmer confirmed", value: p.farmerConfirmed ? "Yes" : "No" },
                      ]} />
                      {diff != null && Math.abs(diff) > 0.15 && <div className="flex items-center gap-2 rounded-lg bg-warn-bg px-3 py-2 text-[12px] text-warn"><AlertTriangle className="size-3.5" />Declared area differs from the registry by {fmt.pct(diff * 100, 0)}.</div>}
                      {p.landholderName && p.landholderName.split(" ")[0] !== f.fullName.split(" ")[0] && <div className="flex items-center gap-2 rounded-lg bg-info-bg px-3 py-2 text-[12px] text-info"><AlertTriangle className="size-3.5" />Registry holder name differs from the farmer name — confirm relationship (e.g. family land).</div>}
                      {perms.verify && (
                        <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                          {p.verificationStatus !== "admin_verified" && <ConfirmButton title="Mark land as administrator verified?" description="Confirms you have checked ownership documents. Recorded in the audit log." action={setParcelVerificationAction} input={{ id: p.id, status: "admin_verified", farmerConfirmed: true }} icon={<ShieldCheck className="size-3.5" />}>Verify</ConfirmButton>}
                          {p.verificationStatus !== "pending_verification" && p.verificationStatus !== "admin_verified" && <ActionButton action={setParcelVerificationAction} input={{ id: p.id, status: "pending_verification" }}>Send for verification</ActionButton>}
                          {p.verificationStatus === "admin_verified" && <ConfirmButton variant="ghost" title="Revoke verification?" action={setParcelVerificationAction} input={{ id: p.id, status: "pending_verification" }}>Revoke</ConfirmButton>}
                        </div>
                      )}
                    </CardBody>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="crops">
          <div className="mb-3 flex justify-end">
            {perms.write && (
              <FormDialog title="Add crop record" schema={V.CropSchema} action={addCropAction} trigger={<Button><Sprout /> Add crop</Button>} defaults={{ farmerId: f.id }}
                fields={[
                  { name: "cropType", label: "Crop", required: true, placeholder: "e.g. Paddy" }, { name: "materialTypeId", label: "Biomass material", type: "select", options: materials },
                  { name: "parcelId", label: "Parcel", type: "select", options: parcelOpts }, { name: "cultivatedAreaAcres", label: "Area (acres)", type: "number", required: true },
                  { name: "sowingDate", label: "Sowing date", type: "date" }, { name: "harvestStart", label: "Harvest start", type: "date" }, { name: "harvestEnd", label: "Harvest end", type: "date" },
                  { name: "estimatedBiomassKg", label: "Estimated biomass (kg)", type: "number", required: true },
                ]} />
            )}
          </div>
          <DataTable rows={data.crops} rowKey={(r) => r.id} columns={[
            { key: "cropType", header: "Crop", cell: (r) => <span className="font-medium text-ink">{r.cropType}</span> }, { key: "material", header: "Biomass material", value: (r) => r.material ?? "—" },
            { key: "cultivatedAreaAcres", header: "Area", align: "right", cell: (r) => fmt.acres(r.cultivatedAreaAcres) },
            { key: "sowingDate", header: "Sown", cell: (r) => fmt.date(r.sowingDate) }, { key: "harvestStart", header: "Harvest window", cell: (r) => `${fmt.dateShort(r.harvestStart)} – ${fmt.dateShort(r.harvestEnd)}` },
            { key: "estimatedBiomassKg", header: "Est. biomass", align: "right", cell: (r) => fmt.t(r.estimatedBiomassKg) },
          ]} />
        </TabsContent>

        <TabsContent value="calls">
          {data.calls.length === 0 ? <EmptyState title="No call records" icon={<PhoneCall />} /> : (
            <div className="space-y-3">
              {data.calls.map((c) => (
                <Link key={c.id} href={`/calls/${c.id}`} className="block">
                  <Card className="p-4 transition hover:border-line-strong">
                    <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-[12px]">{c.id}</span><StatusBadge status={c.status} /><DemoTag kind="SIMULATED AI" /><span className="ml-auto text-[12px] text-ink-3">{fmt.dateTime(c.startedAt)} · {Math.round(c.durationSec / 60)} min</span></div>
                    <p className="mt-2 text-[12.5px] text-ink-2">{c.summary}</p>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="orders">
          <DataTable rows={data.allocations} rowKey={(r) => r.id} rowHref={(r) => `/procurement/${r.orderId}`} emptyTitle="No procurement allocations" columns={[
            { key: "orderId", header: "Order", cell: (r) => <IdCell id={r.orderId} href={`/procurement/${r.orderId}`} /> }, { key: "material", header: "Material" },
            { key: "allocatedQtyKg", header: "Allocated", align: "right", cell: (r) => fmt.kg(r.allocatedQtyKg) }, { key: "deliveredQtyKg", header: "Delivered", align: "right", cell: (r) => fmt.kg(r.deliveredQtyKg) },
            { key: "agreedRate", header: "Rate", align: "right", cell: (r) => `${fmt.inr2(r.agreedRate)}/kg` }, { key: "estCollectionDate", header: "Est. collection", cell: (r) => fmt.date(r.estCollectionDate) },
            { key: "status", header: "Allocation", cell: (r) => <StatusBadge status={r.status} /> }, { key: "orderStatus", header: "Order status", cell: (r) => <StatusBadge status={r.orderStatus} /> },
          ]} />
        </TabsContent>

        <TabsContent value="collections">
          <DataTable rows={data.collections} rowKey={(r) => r.id} rowHref={(r) => `/collections/${r.id}`} exportName={`collections-${f.id}`} emptyTitle="No collections yet" columns={[
            { key: "id", header: "Collection", cell: (r) => <IdCell id={r.id} href={`/collections/${r.id}`} /> }, { key: "completedAt", header: "Date", cell: (r) => fmt.date(r.completedAt) },
            { key: "material", header: "Material" }, { key: "netKg", header: "Net", align: "right", cell: (r) => fmt.kg(r.netKg) }, { key: "acceptedKg", header: "Accepted", align: "right", cell: (r) => fmt.kg(r.acceptedKg) },
            { key: "moisturePct", header: "Moisture", align: "right", cell: (r) => fmt.pct(r.moisturePct) }, { key: "qualityStatus", header: "Quality", cell: (r) => <StatusBadge status={r.qualityStatus} /> },
            { key: "value", header: "Value", align: "right", value: (r) => r.acceptedKg * r.agreedRate, cell: (r) => fmt.inr(r.acceptedKg * r.agreedRate) },
            { key: "farmerConfirmed", header: "Confirmed", value: (r) => (r.farmerConfirmed ? "Yes" : "No"), cell: (r) => r.farmerConfirmed ? <Badge tone="ok">Yes</Badge> : <Badge tone="warn">Missing</Badge> },
          ]} />
        </TabsContent>

        <TabsContent value="finance">
          <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
            <Card>
              <CardHeader title="Payable calculation" description="Shared farmer-payable rule" icon={<Wallet />} />
              <CardBody className="space-y-2 text-[12.5px]">
                {[["Supply value (accepted kg × agreed rate)", data.balance.supplyCredits], ["+ Approved adjustments", data.balance.adjustments], ["= Total payable", data.balance.totalPayable], ["− Payments made", -data.balance.paid]].map(([l, v]) => (
                  <div key={l as string} className="flex justify-between"><span className="text-ink-3">{l}</span><span className="num">{fmt.inr2(v as number)}</span></div>
                ))}
                <div className="flex justify-between border-t border-line pt-2 text-[13.5px] font-semibold"><span>Pending payment</span><span className="num">{fmt.inr2(data.balance.pending)}</span></div>
                {data.balance.pendingAdjustments !== 0 && <p className="text-[11.5px] text-warn">{fmt.inr2(data.balance.pendingAdjustments)} in adjustments await approval and are not included.</p>}
                {perms.finance && (
                  <div className="flex flex-wrap gap-2 pt-3">
                    <FormDialog title="Record farmer payment" description={<span className="inline-flex items-center gap-1.5">Records a transfer in the ledger. <DemoTag kind="NOT CONNECTED" title="No payment gateway is connected" /></span>} schema={V.FarmerPaymentSchema} action={recordFarmerPaymentAction}
                      trigger={<Button size="sm" disabled={data.balance.pending <= 0}>Record payment</Button>} defaults={{ farmerId: f.id, amount: Math.round(data.balance.pending * 100) / 100, date: new Date().toISOString().slice(0, 10), method: "bank_transfer" }}
                      fields={[{ name: "amount", label: "Amount (₹)", type: "number", required: true, hint: `Pending: ${fmt.inr2(data.balance.pending)}` }, { name: "date", label: "Date", type: "date", required: true }, { name: "method", label: "Method", type: "select", options: [{ value: "bank_transfer", label: "Bank transfer" }, { value: "upi", label: "UPI" }, { value: "cheque", label: "Cheque" }] }, { name: "reference", label: "Reference" }, { name: "note", label: "Note", type: "textarea" }]} />
                    <FormDialog title="Request ledger adjustment" description="Adjustments require approval before they change the payable." schema={V.AdjustmentSchema} action={requestAdjustmentAction} trigger={<Button size="sm" variant="secondary">Adjustment</Button>} defaults={{ farmerId: f.id, direction: "credit" }}
                      fields={[{ name: "amount", label: "Amount (₹)", type: "number", required: true }, { name: "direction", label: "Direction", type: "select", options: [{ value: "credit", label: "Credit (increase payable)" }, { value: "debit", label: "Debit (reduce payable)" }] }, { name: "reason", label: "Reason", type: "textarea", required: true }]} />
                  </div>
                )}
              </CardBody>
            </Card>
            <DataTable rows={data.ledger} rowKey={(r) => r.id} exportName={`ledger-${f.id}`} pageSize={10} columns={[
              { key: "date", header: "Date", cell: (r) => fmt.date(r.date) }, { key: "type", header: "Type", value: (r) => fmt.label(r.type) },
              { key: "reference", header: "Reference", cell: (r) => r.collectionId ? <IdCell id={r.reference} href={`/collections/${r.collectionId}`} /> : <span className="font-mono text-[12px]">{r.reference}</span> },
              { key: "note", header: "Note", cell: (r) => <span className="line-clamp-1 max-w-56">{r.note ?? "—"}</span>, hideOnMobile: true },
              { key: "amount", header: "Amount", align: "right", value: (r) => (r.direction === "debit" ? -r.amount : r.amount), cell: (r) => <span className={r.direction === "debit" ? "text-ink-2" : "text-ok"}>{r.direction === "debit" ? "−" : "+"}{fmt.inr2(r.amount)}</span> },
              { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
            ]} />
          </div>
        </TabsContent>

        <TabsContent value="contracts">
          <div className="mb-3 flex justify-end">{perms.contracts && <Link href={`/contracts?new=${f.id}`}><Button variant="secondary"><FileSignature /> New contract</Button></Link>}</div>
          <DataTable rows={data.contracts} rowKey={(r) => r.id} emptyTitle="No supplier contracts" columns={[
            { key: "id", header: "Contract", cell: (r) => <IdCell id={r.id} href={`/contracts?id=${r.id}`} /> }, { key: "material", header: "Material" },
            { key: "baseRate", header: "Base rate", align: "right", cell: (r) => `${fmt.inr2(r.baseRate)}/kg` }, { key: "effectiveDate", header: "Effective", cell: (r) => fmt.date(r.effectiveDate) },
            { key: "expiryDate", header: "Expires", cell: (r) => fmt.date(r.expiryDate) }, { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
          ]} />
        </TabsContent>

        <TabsContent value="activity">
          <Card>
            <CardHeader title="Audit trail" description="All changes to this farmer record" icon={<History />} />
            <CardBody>
              {data.audit.length === 0 ? <EmptyState title="No changes recorded" /> : (
                <Timeline items={data.audit.map((a) => ({ id: a.id, tone: a.actorType === "agent" ? "brand" : a.actorType === "system" ? "neutral" : "info", title: <><b>{a.action}</b> by {a.actor}{a.actorType === "agent" && <> <DemoTag kind="SIMULATED AI" /></>}</>, meta: fmt.dateTime(a.at), body: a.after ? <code className="block truncate rounded bg-surface-2 px-2 py-1 text-[11px] text-ink-3">{JSON.stringify(a.after)}</code> : undefined }))} />
              )}
            </CardBody>
          </Card>
          <Card className="mt-5">
            <CardHeader title="Related exceptions" icon={<ClipboardList />} />
            <CardBody>{data.exceptions.length === 0 ? <p className="text-[12.5px] text-ink-3">None.</p> : data.exceptions.map((e) => <Link key={e.id} href={`/exceptions/${e.id}`} className="flex items-center justify-between border-b border-line py-2 text-[12.5px] last:border-0 hover:text-emerald-strong"><span>{e.title}</span><StatusBadge status={e.status} /></Link>)}</CardBody>
          </Card>
        </TabsContent>
      </Tabs>
    </>
  );
}
