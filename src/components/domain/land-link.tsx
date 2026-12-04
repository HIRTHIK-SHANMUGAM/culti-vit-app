"use client";
import * as React from "react";
import { Search, MapPinned, Link2, CircleCheck, CircleAlert } from "lucide-react";
import { Badge, Button, Dialog, Field, Input, NativeSelect, Switch } from "@/components/ui";
import { DemoTag } from "@/components/ui";
import { GEO } from "@/lib/geo";
import { fmt, cn } from "@/lib/utils";
import { linkParcelAction, searchRegistryAction } from "@/server/actions/ops";
import { useAction } from "@/components/forms";
import { GeoMap } from "@/components/maps";

type Reg = { id: string; recordRef: string; district: string; taluk: string; village: string; surveyNumber: string; subdivision: string | null; recordedAreaAcres: number; holderName: string; landUse: string | null; boundary: [number, number][]; alreadyLinked: boolean };

/**
 * Land identification workflow: search the MOCK registry → review the boundary → link to the farmer.
 * The result is labelled "Mock registry match" until an administrator verifies it.
 */
export function LandLinkDialog({ farmerId, farmerName, farms, trigger, defaults }: { farmerId: string; farmerName: string; farms: { value: string; label: string }[]; trigger: React.ReactNode; defaults?: Partial<{ district: string; taluk: string; village: string; surveyNumber: string }> }) {
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState({ district: defaults?.district ?? "", taluk: defaults?.taluk ?? "", village: defaults?.village ?? "", surveyNumber: defaults?.surveyNumber ?? "" });
  const [results, setResults] = React.useState<Reg[] | null>(null);
  const [sel, setSel] = React.useState<Reg | null>(null);
  const [declared, setDeclared] = React.useState<string>("");
  const [cultivated, setCultivated] = React.useState<string>("");
  const [farmId, setFarmId] = React.useState<string>("");
  const [confirmed, setConfirmed] = React.useState(false);
  const search = useAction(searchRegistryAction, { silent: true, onSuccess: (d) => { setResults(d as Reg[]); setSel(null); } });
  const link = useAction(linkParcelAction, { onSuccess: () => { setOpen(false); setResults(null); setSel(null); } });
  const d = GEO.districts.find((x) => x.name === q.district);
  const t = d?.taluks.find((x) => x.name === q.taluk);
  const submitManual = () => link.run({ farmerId, farmId: farmId || null, surveyNumber: q.surveyNumber.split("/")[0], subdivision: q.surveyNumber.split("/")[1] ?? null, district: q.district, taluk: q.taluk, village: q.village, declaredAreaAcres: declared ? Number(declared) : null, cultivatedAreaAcres: cultivated ? Number(cultivated) : null, farmerConfirmed: confirmed });
  const submit = () => sel && link.run({ farmerId, farmId: farmId || null, registryRecordId: sel.id, surveyNumber: sel.surveyNumber, subdivision: sel.subdivision, district: sel.district, taluk: sel.taluk, village: sel.village, declaredAreaAcres: declared ? Number(declared) : null, cultivatedAreaAcres: cultivated ? Number(cultivated) : null, landholderName: sel.holderName, farmerConfirmed: confirmed });
  return (
    <Dialog open={open} onOpenChange={setOpen} trigger={trigger} size="xl" title={`Identify & link land — ${farmerName}`} description={<span className="inline-flex items-center gap-2">Searches the simulated land registry. <DemoTag kind="DEMO DATA" title="Mock registry — not a government system" /></span>}
      footer={<>
        <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        {results && results.length === 0 && <Button variant="secondary" loading={link.pending} onClick={submitManual} disabled={!q.surveyNumber || !q.village}>Save as farmer-declared (no match)</Button>}
        <Button onClick={submit} loading={link.pending} disabled={!sel || sel.alreadyLinked}><Link2 /> Link selected record</Button>
      </>}>
      <div className="grid gap-3 sm:grid-cols-5">
        <Field label="District"><NativeSelect value={q.district} onChange={(e) => setQ({ district: e.target.value, taluk: "", village: "", surveyNumber: q.surveyNumber })}><option value="">Any</option>{GEO.districts.map((x) => <option key={x.name}>{x.name}</option>)}</NativeSelect></Field>
        <Field label="Taluk"><NativeSelect value={q.taluk} disabled={!d} onChange={(e) => setQ({ ...q, taluk: e.target.value, village: "" })}><option value="">Any</option>{d?.taluks.map((x) => <option key={x.name}>{x.name}</option>)}</NativeSelect></Field>
        <Field label="Village"><NativeSelect value={q.village} disabled={!t} onChange={(e) => setQ({ ...q, village: e.target.value })}><option value="">Any</option>{t?.villages.map((x) => <option key={x.name}>{x.name}</option>)}</NativeSelect></Field>
        <Field label="Survey no. / subdivision"><Input value={q.surveyNumber} placeholder="e.g. 124/2A" onChange={(e) => setQ({ ...q, surveyNumber: e.target.value })} /></Field>
        <div className="flex items-end"><Button className="w-full" variant="dark" loading={search.pending} onClick={() => search.run({ ...q })}><Search /> Search registry</Button></div>
      </div>
      {results && (
        <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1fr]">
          <div className="space-y-2">
            <div className="text-[12px] text-ink-3">{results.length} simulated record{results.length === 1 ? "" : "s"} found</div>
            {results.length === 0 && <div className="flex items-start gap-2 rounded-lg border border-warn/30 bg-warn-bg p-3 text-[12.5px] text-warn"><CircleAlert className="mt-0.5 size-4" />No match in the mock registry. You can still save the parcel as farmer-declared; it will be marked “Match not found” for follow-up.</div>}
            <div className="max-h-72 space-y-2 overflow-y-auto scrollbar-thin pr-1">
              {results.map((r) => (
                <button key={r.id} type="button" onClick={() => { setSel(r); if (!declared) setDeclared(String(r.recordedAreaAcres)); }} disabled={r.alreadyLinked}
                  className={cn("w-full rounded-lg border p-3 text-left transition", sel?.id === r.id ? "border-emerald bg-emerald-soft/50" : "border-line hover:border-line-strong", r.alreadyLinked && "opacity-60")}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[12px] font-medium">{r.recordRef}</span>
                    {r.alreadyLinked ? <Badge tone="neutral">Already linked</Badge> : sel?.id === r.id ? <Badge tone="ok" dot>Selected</Badge> : <Badge tone="info">Mock registry</Badge>}
                  </div>
                  <div className="mt-1 text-[12.5px]">Survey <b>{r.surveyNumber}{r.subdivision ? `/${r.subdivision}` : ""}</b> · {r.village}, {r.taluk}</div>
                  <div className="text-[12px] text-ink-3">Holder: {r.holderName} · {fmt.acres(r.recordedAreaAcres)} · {r.landUse ?? "—"}</div>
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-3">
            <GeoMap height={220} layers={{ polygons: results.map((r) => ({ id: r.id, positions: r.boundary, label: `${r.surveyNumber}${r.subdivision ? "/" + r.subdivision : ""} · ${r.holderName}`, color: sel?.id === r.id ? "#0f9f6e" : "#8e9a94", selected: sel?.id === r.id, onClick: () => !r.alreadyLinked && setSel(r) })) }} note="Simulated boundaries" />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Declared area (acres)" hint={sel ? `Registry: ${fmt.acres(sel.recordedAreaAcres)}` : undefined}><Input type="number" step="0.01" value={declared} onChange={(e) => setDeclared(e.target.value)} /></Field>
              <Field label="Cultivated area (acres)"><Input type="number" step="0.01" value={cultivated} onChange={(e) => setCultivated(e.target.value)} /></Field>
              <Field label="Link to farm" className="col-span-2"><NativeSelect value={farmId} onChange={(e) => setFarmId(e.target.value)}><option value="">None</option>{farms.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}</NativeSelect></Field>
            </div>
            <label className="flex items-center gap-2 text-[12.5px] text-ink-2"><Switch checked={confirmed} onCheckedChange={setConfirmed} /> Farmer confirmed this land is theirs</label>
            {sel && declared && Math.abs(Number(declared) - sel.recordedAreaAcres) / sel.recordedAreaAcres > 0.15 && (
              <div className="flex items-start gap-2 rounded-lg bg-warn-bg p-2.5 text-[12px] text-warn"><CircleAlert className="mt-0.5 size-3.5" />Declared area differs from the registry by more than 15%. An exception will be raised for review.</div>
            )}
            {sel && <div className="flex items-start gap-2 rounded-lg bg-info-bg p-2.5 text-[12px] text-info"><CircleCheck className="mt-0.5 size-3.5" />Will be saved as <b>&nbsp;Mock registry match{confirmed ? "" : " · pending verification"}</b>. An administrator must verify before it counts as verified land.</div>}
          </div>
        </div>
      )}
      {!results && <div className="mt-6 flex flex-col items-center gap-2 py-6 text-center text-[12.5px] text-ink-3"><MapPinned className="size-6" />Search by village and survey number, e.g. <button className="font-mono text-ink underline" onClick={() => setQ({ district: "Vellanur", taluk: "Vellanur North", village: "Pudhupalayam", surveyNumber: "124/2A" })}>Pudhupalayam · 124/2A</button></div>}
    </Dialog>
  );
}
