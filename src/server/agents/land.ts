import "server-only";
import * as s from "@/db/schema";
import { statusMeta } from "@/lib/status";
import type { Tx } from "../core";
import type { Answer } from "./runtime";

const label = (v: string) => statusMeta(v).label;

/** Land Intelligence Agent Q&A — SIMULATED; answers come from the MOCK registry and parcel tables. */
export function answerLand(db: Tx, question: string): Answer {
  const q = question.toLowerCase();
  const registry = db.select().from(s.registryRecords).all();
  const parcels = db.select().from(s.landParcels).all();
  const farmers = new Map(db.select({ id: s.farmers.id, n: s.farmers.fullName }).from(s.farmers).all().map((f) => [f.id, f.n]));
  const base = { agent: "land" as const, sources: [{ label: "Land Intelligence", href: "/land" }] };

  // survey number lookup, e.g. "124/2A in Pudhupalayam"
  const sv = /(?:survey|s\.?\s*no\.?)?\s*(\d{1,4})\s*(?:\/|-|\s)\s*([0-9]*[a-z]?)\b/i.exec(question);
  const village = [...new Set(registry.map((r) => r.village))].find((v) => q.includes(v.toLowerCase()));
  if (sv && (q.includes("survey") || q.includes("registry") || q.includes("land") || village)) {
    const num = sv[1], sub = (sv[2] ?? "").toUpperCase();
    const hits = registry.filter((r) => r.surveyNumber === num && (!sub || (r.subdivision ?? "").toUpperCase() === sub) && (!village || r.village === village));
    if (!hits.length) {
      return { ...base, intent: "registry_lookup", title: `Survey ${num}${sub ? "/" + sub : ""} — not found`, blocks: [{ type: "text", text: `No record for survey ${num}${sub ? "/" + sub : ""}${village ? ` in ${village}` : ""} exists in the MOCK registry. This registry is simulated and covers only demo villages; absence here says nothing about real land.` }], followUps: ["Which parcels have area discrepancies?", "How many acres are administrator-verified?"] };
    }
    return {
      ...base, intent: "registry_lookup", title: `Survey ${num}${sub ? "/" + sub : ""} in the mock registry`,
      blocks: [
        { type: "text", text: `${hits.length} matching record${hits.length > 1 ? "s" : ""} in the SIMULATED registry.` },
        { type: "table", columns: ["Record", "Village", "Survey", "Holder", "Recorded area", "Linked to"], rows: hits.map((r) => { const p = parcels.find((x) => x.registryRecordId === r.id); return [r.recordRef, r.village, `${r.surveyNumber}/${r.subdivision ?? ""}`, r.holderName || "—", `${r.recordedAreaAcres} ac`, p ? `${farmers.get(p.farmerId) ?? p.farmerId} (${label(p.verificationStatus)})` : "Unlinked — available to match"]; }) },
        { type: "text", text: "A registry match is not verification: an administrator must still verify the parcel." },
      ],
      sources: hits.map((r) => ({ label: r.recordRef, href: "/land?tab=registry" })), followUps: ["Which parcels are pending verification?", "Show land for FRM-0003"],
    };
  }

  const fid = /frm-\d{4}/i.exec(question)?.[0].toUpperCase() ?? [...farmers.entries()].find(([, n]) => q.includes(n.toLowerCase()))?.[0];
  if (fid) {
    const ps = parcels.filter((p) => p.farmerId === fid);
    return { ...base, intent: "farmer_land", title: `Land for ${farmers.get(fid) ?? fid}`, blocks: ps.length ? [{ type: "metrics", items: [{ label: "Parcels", value: String(ps.length) }, { label: "Registry area", value: `${ps.reduce((a, p) => a + (p.registryAreaAcres ?? 0), 0).toFixed(1)} ac` }, { label: "Declared area", value: `${ps.reduce((a, p) => a + (p.declaredAreaAcres ?? 0), 0).toFixed(1)} ac` }] }, { type: "table", columns: ["Parcel", "Village", "Survey", "Registry", "Declared", "Status"], rows: ps.map((p) => [p.id, p.village, `${p.surveyNumber}/${p.subdivision ?? ""}`, p.registryAreaAcres != null ? `${p.registryAreaAcres} ac` : "—", p.declaredAreaAcres != null ? `${p.declaredAreaAcres} ac` : "—", label(p.verificationStatus)]) }] : [{ type: "text", text: `${farmers.get(fid) ?? fid} has no linked land parcels yet.` }], sources: [{ label: `Farmer ${fid}`, href: `/farmers/${fid}?tab=land` }], followUps: ["Which parcels have area discrepancies?"] };
  }

  if (/discrepan|mismatch|differ/.test(q)) {
    const rows = parcels.filter((p) => p.registryAreaAcres && p.declaredAreaAcres && Math.abs(p.declaredAreaAcres - p.registryAreaAcres) / p.registryAreaAcres > 0.15).map((p) => [p.id, farmers.get(p.farmerId) ?? p.farmerId, `${p.registryAreaAcres} ac`, `${p.declaredAreaAcres} ac`, `${Math.round(((p.declaredAreaAcres! - p.registryAreaAcres!) / p.registryAreaAcres!) * 100)}%`]);
    return { ...base, intent: "land_discrepancy", title: "Area discrepancies above 15%", blocks: rows.length ? [{ type: "table", columns: ["Parcel", "Farmer", "Registry", "Declared", "Difference"], rows }] : [{ type: "text", text: "No parcel has a declared area differing from the mock registry by more than 15%." }], sources: [{ label: "Land Intelligence", href: "/land" }], followUps: ["Which parcels are pending verification?"] };
  }

  if (/verif|pending|status/.test(q)) {
    const counts = new Map<string, number>();
    for (const p of parcels) counts.set(p.verificationStatus, (counts.get(p.verificationStatus) ?? 0) + 1);
    return { ...base, intent: "land_status", title: "Parcel verification status", blocks: [{ type: "bar", title: "Parcels by status", items: [...counts.entries()].map(([k, v]) => ({ label: label(k), value: v, display: String(v) })) }, { type: "text", text: "Only 'Admin verified' parcels are treated as verified. 'Mock registry match' means the simulated registry agrees with the farmer's claim but nobody has confirmed it." }], sources: [{ label: "Land Intelligence", href: "/land" }] };
  }

  const total = parcels.reduce((a, p) => a + (p.registryAreaAcres ?? p.declaredAreaAcres ?? 0), 0);
  const verified = parcels.filter((p) => p.verificationStatus === "admin_verified").reduce((a, p) => a + (p.registryAreaAcres ?? p.declaredAreaAcres ?? 0), 0);
  const byVillage = new Map<string, number>();
  for (const p of parcels) byVillage.set(p.village, (byVillage.get(p.village) ?? 0) + (p.registryAreaAcres ?? p.declaredAreaAcres ?? 0));
  return {
    ...base, intent: "land_summary", title: "Land coverage summary",
    blocks: [{ type: "metrics", items: [{ label: "Parcels", value: String(parcels.length) }, { label: "Total area", value: `${total.toFixed(1)} ac` }, { label: "Admin-verified", value: `${verified.toFixed(1)} ac`, tone: "ok" }, { label: "Registry records", value: String(registry.length), hint: "SIMULATED" }] }, { type: "bar", title: "Acres by village", items: [...byVillage.entries()].sort((a, b) => b[1] - a[1]).map(([l, v]) => ({ label: l, value: v, display: `${v.toFixed(1)} ac` })) }, { type: "text", text: "Try asking about a survey number, e.g. “Is survey 124/2A in Pudhupalayam in the registry?”" }],
    sources: [{ label: "Land Intelligence", href: "/land" }], followUps: ["Is survey 124/2A in Pudhupalayam in the registry?", "Which parcels have area discrepancies?"],
  };
}
