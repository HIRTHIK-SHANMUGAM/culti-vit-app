"use client";
import * as React from "react";
import Link from "next/link";
import { Map as MapIcon, Layers, ShieldCheck, FileSearch, Link2, AlertTriangle, CircleHelp } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, DemoTag, NativeSelect, Segmented, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { DataTable, IdCell, Kpi, PageHeader, SimNote, StatusBadge } from "@/components/data";
import { GeoMap } from "@/components/maps";
import { LandLinkDialog } from "@/components/domain/land-link";
import { ConfirmButton } from "@/components/forms";
import { setParcelVerificationAction } from "@/server/actions/ops";
import { fmt } from "@/lib/utils";
import { useTabParam } from "@/components/data/range-filter";
import type * as S from "@/db/schema";

type Parcel = typeof S.landParcels.$inferSelect & { farmerName: string };
type Reg = typeof S.registryRecords.$inferSelect & { linked: boolean };
const COLOR: Record<string, string> = { admin_verified: "#0f9f6e", mock_registry_match: "#257de0", pending_verification: "#f2a600", farmer_declared: "#8e9a94", match_not_found: "#c2312d" };

export function LandView({ parcels, registry, plant, crops, farmers, farms, perms }: {
  parcels: Parcel[]; registry: Reg[]; plant: { lat: number; lng: number; name: string }; crops: { parcelId: string | null; cropType: string; est: number; harvestStart: string | null }[];
  farmers: { value: string; label: string; district: string; taluk: string; village: string; name: string }[]; farms: { value: string; label: string; farmerId: string }[]; perms: { write: boolean; verify: boolean };
}) {
  const [tab, setTab] = useTabParam("map");
  const [layer, setLayer] = React.useState<"status" | "crop">("status");
  const [showRegistry, setShowRegistry] = React.useState(true);
  const [farmer, setFarmer] = React.useState("");
  const selFarmer = farmers.find((f) => f.value === farmer);
  const discrepancy = (p: Parcel) => p.registryAreaAcres && p.declaredAreaAcres ? Math.abs(p.declaredAreaAcres - p.registryAreaAcres) / p.registryAreaAcres : 0;
  const queue = parcels.filter((p) => ["pending_verification", "match_not_found", "farmer_declared", "mock_registry_match"].includes(p.verificationStatus) || discrepancy(p) > 0.15);
  const cropOf = (pid: string) => crops.find((c) => c.parcelId === pid);
  const CROP_COL: Record<string, string> = { Paddy: "#0f9f6e", Sugarcane: "#6a4ce2", Coconut: "#f47230", Maize: "#f2a600", Banana: "#ee7fac" };
  const acres = (p: Parcel) => p.registryAreaAcres ?? p.declaredAreaAcres ?? 0;

  return (
    <>
      <PageHeader title="Land Intelligence" tags={<DemoTag kind="DEMO DATA" title="Registry records are simulated" />}
        description="Farmer land parcels matched against a SIMULATED land registry. No government system is connected; statuses show how each record was identified."
        actions={perms.write && (
          <div className="flex items-end gap-2">
            <div className="w-64"><NativeSelect aria-label="Farmer to link land for" value={farmer} onChange={(e) => setFarmer(e.target.value)}><option value="">Choose farmer to link land…</option>{farmers.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}</NativeSelect></div>
            {selFarmer ? <LandLinkDialog key={farmer} farmerId={selFarmer.value} farmerName={selFarmer.name} farms={farms.filter((x) => x.farmerId === farmer)} defaults={{ district: selFarmer.district, taluk: selFarmer.taluk, village: selFarmer.village }} trigger={<Button><Link2 /> Identify land</Button>} /> : <Button disabled><Link2 /> Identify land</Button>}
          </div>
        )} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Linked parcels" value={parcels.length} icon={<Layers />} hint={fmt.acres(parcels.reduce((a, p) => a + acres(p), 0))} />
        <Kpi label="Administrator verified" value={parcels.filter((p) => p.verificationStatus === "admin_verified").length} icon={<ShieldCheck />} />
        <Kpi label="Awaiting verification" value={parcels.filter((p) => ["pending_verification", "mock_registry_match"].includes(p.verificationStatus)).length} icon={<FileSearch />} tone="warn" />
        <Kpi label="Area discrepancies" value={parcels.filter((p) => discrepancy(p) > 0.15).length} icon={<AlertTriangle />} tone="bad" hint="> 15% declared vs registry" />
        <Kpi label="Mock registry records" value={registry.length} icon={<CircleHelp />} hint={`${registry.filter((r) => !r.linked).length} not yet linked`} />
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="map">Map</TabsTrigger>
          <TabsTrigger value="parcels" count={parcels.length}>Parcels</TabsTrigger>
          <TabsTrigger value="queue" count={queue.length}>Identification queue</TabsTrigger>
          <TabsTrigger value="registry" count={registry.length}>Mock registry</TabsTrigger>
        </TabsList>
        <TabsContent value="map">
          <Card>
            <CardHeader title="Parcel map" description="Click a parcel for details. Dashed outlines are unlinked mock-registry records." icon={<MapIcon />}
              action={<div className="flex items-center gap-2"><Segmented size="sm" value={layer} onChange={setLayer} options={[{ value: "status", label: "Verification" }, { value: "crop", label: "Crop" }]} /><Button size="sm" variant={showRegistry ? "secondary" : "ghost"} onClick={() => setShowRegistry((x) => !x)}>Registry layer</Button></div>} />
            <CardBody>
              <GeoMap height={540} layers={{
                plant,
                polygons: [
                  ...(showRegistry ? registry.filter((r) => !r.linked).map((r) => ({ id: r.id, positions: r.boundary, color: "#8e9a94", dashed: true, label: `Unlinked mock record ${r.surveyNumber}${r.subdivision ? "/" + r.subdivision : ""} · ${r.holderName}` })) : []),
                  ...parcels.filter((p) => p.boundary).map((p) => {
                    const c = cropOf(p.id);
                    return {
                      id: p.id, positions: p.boundary!, color: layer === "status" ? COLOR[p.verificationStatus] : CROP_COL[c?.cropType ?? ""] ?? "#8e9a94",
                      label: `${p.farmerName} · ${p.surveyNumber}${p.subdivision ? "/" + p.subdivision : ""}`,
                      popup: (
                        <div className="min-w-52 space-y-1">
                          <div className="font-semibold">{p.farmerName}</div>
                          <div>Survey {p.surveyNumber}{p.subdivision ? "/" + p.subdivision : ""} · {p.village}</div>
                          <div>Registry {fmt.acres(p.registryAreaAcres)} · Declared {fmt.acres(p.declaredAreaAcres)}</div>
                          <div>Crop: {c ? `${c.cropType} · est. ${fmt.t(c.est)}` : "—"}</div>
                          <div>Status: {fmt.label(p.verificationStatus)}</div>
                          <a className="font-medium text-emerald-700 underline" href={`/farmers/${p.farmerId}?tab=land`}>Open farmer →</a>
                        </div>
                      ),
                    };
                  }),
                ],
              }}
                legend={layer === "status" ? [...Object.entries(COLOR).map(([k, c]) => ({ label: fmt.label(k), color: c, shape: "area" as const })), ...(showRegistry ? [{ label: "Unlinked registry (mock)", color: "#8e9a94", shape: "line" as const }] : [])] : Object.entries(CROP_COL).map(([k, c]) => ({ label: k, color: c, shape: "area" as const }))} />
              <div className="mt-3"><SimNote kind="DEMO DATA">Boundaries and registry records are generated for demonstration. In production, integrate a state land-records API at the registry service boundary (see docs/ARCHITECTURE.md).</SimNote></div>
            </CardBody>
          </Card>
        </TabsContent>
        <TabsContent value="parcels">
          <DataTable rows={parcels} rowKey={(r) => r.id} rowHref={(r) => `/farmers/${r.farmerId}?tab=land`} exportName="land-parcels" searchKeys={["id", "farmerName", "surveyNumber", "village", "landholderName"]}
            filters={[{ key: "st", label: "Status", options: Object.keys(COLOR).map((k) => ({ value: k, label: fmt.label(k) })), get: (r) => r.verificationStatus }, { key: "v", label: "Village", options: [...new Set(parcels.map((p) => p.village))].map((v) => ({ value: v, label: v })), get: (r) => r.village }]}
            columns={[
              { key: "id", header: "Parcel", cell: (r) => <IdCell id={r.id} /> }, { key: "farmerName", header: "Farmer", cell: (r) => <Link href={`/farmers/${r.farmerId}`} onClick={(e) => e.stopPropagation()} className="font-medium text-ink hover:underline">{r.farmerName}</Link> },
              { key: "surveyNumber", header: "Survey no.", value: (r) => `${r.surveyNumber}${r.subdivision ? "/" + r.subdivision : ""}` }, { key: "village", header: "Village" },
              { key: "registryAreaAcres", header: "Registry", align: "right", cell: (r) => fmt.acres(r.registryAreaAcres) }, { key: "declaredAreaAcres", header: "Declared", align: "right", cell: (r) => fmt.acres(r.declaredAreaAcres) },
              { key: "disc", header: "Δ", align: "right", value: (r) => Math.round(discrepancy(r) * 100), cell: (r) => discrepancy(r) > 0.15 ? <Badge tone="bad">{Math.round(discrepancy(r) * 100)}%</Badge> : <span className="text-ink-3">{Math.round(discrepancy(r) * 100)}%</span> },
              { key: "landholderName", header: "Registry holder", hideOnMobile: true, value: (r) => r.landholderName ?? "—" },
              { key: "verificationStatus", header: "Status", cell: (r) => <StatusBadge status={r.verificationStatus} /> },
            ]} />
        </TabsContent>
        <TabsContent value="queue">
          <div className="space-y-3">
            {queue.map((p) => (
              <Card key={p.id} className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><Link href={`/farmers/${p.farmerId}?tab=land`} className="font-medium hover:underline">{p.farmerName}</Link><span className="font-mono text-[12px] text-ink-3">{p.id}</span><StatusBadge status={p.verificationStatus} />{discrepancy(p) > 0.15 && <Badge tone="bad">Area Δ {Math.round(discrepancy(p) * 100)}%</Badge>}</div>
                  <div className="mt-1 text-[12.5px] text-ink-3">Survey {p.surveyNumber}{p.subdivision ? "/" + p.subdivision : ""} · {p.village} · registry {fmt.acres(p.registryAreaAcres)} · declared {fmt.acres(p.declaredAreaAcres)} · holder {p.landholderName ?? "—"} · farmer confirmed: {p.farmerConfirmed ? "yes" : "no"}</div>
                </div>
                {perms.verify && <div className="flex gap-2">
                  <ConfirmButton title={`Verify parcel ${p.id}?`} description="Confirms ownership documents were checked." action={setParcelVerificationAction} input={{ id: p.id, status: "admin_verified", farmerConfirmed: true }} icon={<ShieldCheck className="size-3.5" />}>Verify</ConfirmButton>
                  {p.verificationStatus !== "match_not_found" && <ConfirmButton variant="secondary" title="Mark as match not found?" action={setParcelVerificationAction} input={{ id: p.id, status: "match_not_found" }}>No match</ConfirmButton>}
                </div>}
              </Card>
            ))}
            {queue.length === 0 && <p className="text-[12.5px] text-ink-3">Queue is empty.</p>}
          </div>
        </TabsContent>
        <TabsContent value="registry">
          <SimNote kind="DEMO DATA">This table is a mock land registry generated for the demo. It is not connected to any government system.</SimNote>
          <div className="mt-3">
            <DataTable rows={registry} rowKey={(r) => r.id} exportName="mock-registry" searchKeys={["recordRef", "surveyNumber", "holderName", "village"]}
              filters={[{ key: "l", label: "Linked", options: [{ value: "yes", label: "Linked" }, { value: "no", label: "Not linked" }], get: (r) => (r.linked ? "yes" : "no") }]}
              columns={[
                { key: "recordRef", header: "Record ref", cell: (r) => <span className="font-mono text-[12px]">{r.recordRef}</span> }, { key: "surveyNumber", header: "Survey", value: (r) => `${r.surveyNumber}${r.subdivision ? "/" + r.subdivision : ""}` },
                { key: "village", header: "Village" }, { key: "taluk", header: "Taluk", hideOnMobile: true }, { key: "holderName", header: "Holder" },
                { key: "recordedAreaAcres", header: "Area", align: "right", cell: (r) => fmt.acres(r.recordedAreaAcres) }, { key: "landUse", header: "Land use", hideOnMobile: true, value: (r) => r.landUse ?? "—" },
                { key: "linked", header: "Linked", value: (r) => (r.linked ? "Yes" : "No"), cell: (r) => r.linked ? <Badge tone="ok">Linked</Badge> : <Badge tone="neutral">Unlinked</Badge> },
              ]} />
          </div>
        </TabsContent>
      </Tabs>
    </>
  );
}
