"use client";
import { Users, UserCheck, Copy, Wallet } from "lucide-react";
import { Badge } from "@/components/ui";
import { DataTable, IdCell, Kpi, PageHeader, StatusBadge, type Column } from "@/components/data";
import { fmt } from "@/lib/utils";
import { RegisterFarmerDialog } from "./register-dialog";

type Row = {
  id: string; fullName: string; phone: string; village: string; district: string; taluk: string; accountStatus: string; verificationStatus: string; registrationSource: string;
  registeredAt: string; landAcres: number; parcels: number; crops: string; suppliedKg: number; pending: number; overdue: boolean; possibleDuplicate: boolean;
};
const SRC: Record<string, string> = { mobile_app: "Mobile app", ai_call: "AI call", field_team: "Field team", admin: "Administrator" };

export function FarmersView({ rows, canWrite }: { rows: Row[]; canWrite: boolean }) {
  const cols: Column<Row>[] = [
    { key: "id", header: "Farmer ID", cell: (r) => <IdCell id={r.id} href={`/farmers/${r.id}`} /> },
    { key: "fullName", header: "Name", cell: (r) => <div className="min-w-36"><div className="font-medium text-ink">{r.fullName}</div><div className="text-[11.5px] text-ink-3">{r.phone}</div></div> },
    { key: "village", header: "Location", cell: (r) => <div><div>{r.village}</div><div className="text-[11.5px] text-ink-3">{r.taluk}, {r.district}</div></div> },
    { key: "landAcres", header: "Land", align: "right", cell: (r) => <span>{fmt.acres(r.landAcres)}<span className="block text-[11px] text-ink-3">{r.parcels} parcel{r.parcels === 1 ? "" : "s"}</span></span>, hideOnMobile: true },
    { key: "crops", header: "Crops", hideOnMobile: true, cell: (r) => <span className="line-clamp-1 max-w-40">{r.crops || "—"}</span> },
    { key: "suppliedKg", header: "Supplied", align: "right", cell: (r) => fmt.t(r.suppliedKg) },
    { key: "pending", header: "Payable", align: "right", cell: (r) => <span className={r.overdue ? "font-medium text-bad" : ""}>{fmt.inr(r.pending)}{r.overdue && <span className="block text-[11px]">overdue</span>}</span> },
    { key: "accountStatus", header: "Status", cell: (r) => <div className="flex flex-col items-start gap-1"><StatusBadge status={r.accountStatus} />{r.possibleDuplicate && <Badge tone="warn">Possible duplicate</Badge>}</div> },
    { key: "verificationStatus", header: "Verification", cell: (r) => <StatusBadge status={r.verificationStatus} />, hideOnMobile: true },
    { key: "registrationSource", header: "Source", value: (r) => SRC[r.registrationSource] ?? r.registrationSource, hideOnMobile: true },
    { key: "registeredAt", header: "Registered", value: (r) => r.registeredAt, cell: (r) => fmt.date(r.registeredAt), hideOnMobile: true },
  ];
  const opts = (k: keyof Row, label?: (v: string) => string) => [...new Set(rows.map((r) => String(r[k])))].sort().map((v) => ({ value: v, label: label ? label(v) : fmt.label(v) }));
  return (
    <>
      <PageHeader title="Farmer Management" description="Registered biomass suppliers, their land, supply history and payables." actions={canWrite && <RegisterFarmerDialog />} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Farmers" value={rows.length} icon={<Users />} hint={`${rows.filter((r) => r.accountStatus === "active").length} active`} />
        <Kpi label="Verified" value={rows.filter((r) => r.verificationStatus === "verified").length} icon={<UserCheck />} hint="Land verified by an administrator" />
        <Kpi label="Possible duplicates" value={rows.filter((r) => r.possibleDuplicate).length} icon={<Copy />} tone="warn" hint="Same phone number — never auto-merged" />
        <Kpi label="Pending payables" value={rows.reduce((a, r) => a + r.pending, 0)} format="inrCompact" icon={<Wallet />} hint={`${rows.filter((r) => r.overdue).length} overdue`} />
      </div>
      <DataTable rows={rows} columns={cols} rowHref={(r) => `/farmers/${r.id}`} rowKey={(r) => r.id} exportName="farmers" searchPlaceholder="Search name, phone, village, ID…"
        searchKeys={["id", "fullName", "phone", "village", "district", "crops"]}
        initialSort={{ key: "registeredAt", dir: "desc" }}
        filters={[
          { key: "status", label: "Status", options: opts("accountStatus"), get: (r) => r.accountStatus },
          { key: "verif", label: "Verification", options: opts("verificationStatus"), get: (r) => r.verificationStatus },
          { key: "district", label: "District", options: opts("district", (v) => v), get: (r) => r.district },
          { key: "src", label: "Source", options: opts("registrationSource", (v) => SRC[v] ?? v), get: (r) => r.registrationSource },
        ]}
        mobileCard={(r) => (
          <div className="flex items-start justify-between gap-3">
            <div><div className="font-medium">{r.fullName}</div><div className="text-[12px] text-ink-3">{r.id} · {r.village} · {fmt.acres(r.landAcres)}</div></div>
            <StatusBadge status={r.accountStatus} />
          </div>
        )}
      />
    </>
  );
}
