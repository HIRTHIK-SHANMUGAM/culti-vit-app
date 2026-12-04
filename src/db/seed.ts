/**
 * Deterministic DEMONSTRATION dataset.
 *
 * The seed does not insert pre-computed totals. It replays ~4 months of business activity
 * through the same domain services the application uses (orders → allocations → collections →
 * inventory → production → product lots → sales → payments), so every quantity and amount is
 * internally consistent and derived by the shared business rules.
 */
import { eq } from "drizzle-orm";
import * as s from "./schema";
import type { DB, Ctx, Tx } from "@/server/core";
import { nextId, PREFIX, round } from "@/server/core";
import { hashPassword } from "@/lib/password";
import { GEO, PLANT, VILLAGES, parcelPolygon } from "@/lib/geo";
import * as farmersSvc from "@/server/services/farmers";
import * as proc from "@/server/services/procurement";
import * as field from "@/server/services/field";
import * as prod from "@/server/services/production";
import * as com from "@/server/services/commerce";
import { requestApproval } from "@/server/services/approvals";
import { evaluateMaintenanceRules } from "@/server/services/production";

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DEMO_PASSWORD = "fibreflow-demo";

export const DEMO_USERS = [
  { name: "Aarav Menon", email: "admin@fibreflow.demo", role: "super_admin", title: "Platform Owner" },
  { name: "Divya Raghavan", email: "operations@fibreflow.demo", role: "operations_manager", title: "Head of Operations" },
  { name: "Karthik Subramaniam", email: "procurement@fibreflow.demo", role: "procurement_manager", title: "Procurement Lead" },
  { name: "Meena Krishnan", email: "field@fibreflow.demo", role: "field_ops_manager", title: "Field Operations Manager" },
  { name: "Rahul Iyer", email: "production@fibreflow.demo", role: "production_manager", title: "Plant & Production Manager" },
  { name: "Lakshmi Narayanan", email: "finance@fibreflow.demo", role: "finance_manager", title: "Finance Controller" },
  { name: "Guest Evaluator", email: "viewer@fibreflow.demo", role: "viewer", title: "Read-only reviewer" },
];

const FARMER_NAMES = [
  "Murugan Selvaraj", "Kavitha Ramasamy", "Senthil Kumar P", "Palaniammal V", "Arumugam Natarajan", "Saravanan Gounder",
  "Revathi Shanmugam", "Velusamy K", "Jayanthi Periyasamy", "Ramesh Chinnasamy", "Selvi Manickam", "Ganesan Ponnusamy",
  "Thangaraj M", "Vasuki Elango", "Kumaresan S", "Sumathi Rajendran", "Prabhu Venkatesan", "Anitha Durairaj",
  "Balasubramani R", "Chitra Loganathan", "Dhanapal Kannan", "Indira Mohan", "Manoharan T", "Nandhini Sekar",
  "Rajkumar Palanisamy", "Shanthi Kaliappan", "Ezhil Arasan", "Vijayalakshmi G",
];

const MATERIALS = [
  { id: "MAT-RS", name: "Rice straw", category: "Agricultural residue", rate: 2.2, crop: "Paddy" },
  { id: "MAT-SB", name: "Sugarcane bagasse", category: "Agro-industrial residue", rate: 1.8, crop: "Sugarcane" },
  { id: "MAT-CH", name: "Coconut husk", category: "Plantation residue", rate: 2.8, crop: "Coconut" },
  { id: "MAT-MS", name: "Maize stalk", category: "Agricultural residue", rate: 2.0, crop: "Maize" },
  { id: "MAT-BP", name: "Banana pseudo-stem", category: "Plantation residue", rate: 1.5, crop: "Banana" },
];

export function seedDatabase(db: DB, opts: { today?: Date; seed?: number } = {}) {
  const today = opts.today ?? new Date();
  const rnd = mulberry32(opts.seed ?? 20261204);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const between = (a: number, b: number) => a + rnd() * (b - a);
  const base = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const at = (day: number, hour = 9, min = 0) => new Date(base + day * 86_400_000 + hour * 3_600_000 + min * 60_000).toISOString();
  const date = (day: number) => at(day).slice(0, 10);

  db.transaction((tx: Tx) => {
    const ctx: Ctx = { db: tx, actor: "Demo data seed", actorType: "system", now: at(-130) };
    const when = (iso: string) => {
      ctx.now = iso;
      return ctx;
    };

    // ── Users & settings ──────────────────────────────────────────
    const pw = hashPassword(DEMO_PASSWORD);
    for (const u of DEMO_USERS)
      tx.insert(s.users).values({ id: nextId(tx, PREFIX.user, 3), ...u, passwordHash: pw, status: "active", createdAt: at(-200) }).run();

    const settings: Record<string, unknown> = {
      company: { name: "FibreFlow Biomass Pvt. Ltd. (demo)", currency: "INR", timezone: "Asia/Kolkata" },
      plant: PLANT,
      units: { weight: "kg", area: "acres", currency: "₹", energy: "kWh" },
      materialCategories: ["Agricultural residue", "Agro-industrial residue", "Plantation residue"],
      productCategories: ["Fuel products", "Fibre products", "Panel products", "Soil products"],
      thresholds: { weightDiscrepancyPct: 15, landAreaDiscrepancyPct: 15, lowInventoryKg: 3000, maintenanceHoursWarning: 10, maintenanceDaysWarning: 7, farmerPaymentOverdueDays: 30 },
      tariff: { electricityPerKwh: 8.5, labourPerOperatorHour: 180 },
      pricingRules: { supplyElasticity: 0.12, moistureBaseline: 18, moisturePenaltyPerPct: 0.04, maxChangePct: 10, transportCostPerKgPerKm: 0.012 },
    };
    for (const [key, value] of Object.entries(settings)) tx.insert(s.settings).values({ key, value, updatedAt: at(-200) }).run();

    // ── Materials & quality parameters ────────────────────────────
    for (const m of MATERIALS) tx.insert(s.materialTypes).values({ id: m.id, name: m.name, category: m.category, unit: "kg", description: `${m.crop} residue collected from partner farms`, active: true }).run();
    const qp = (materialTypeId: string, name: string, unit: string | null, min: number | null, max: number | null, required = false) =>
      tx.insert(s.qualityParameters).values({ id: nextId(tx, PREFIX.qparam, 3), materialTypeId, name, unit, minValue: min, maxValue: max, required }).run();
    for (const m of MATERIALS) qp(m.id, "Moisture", "%", null, m.id === "MAT-BP" ? 70 : 25, true);
    qp("MAT-RS", "Foreign matter", "%", null, 5);
    qp("MAT-SB", "Pith content", "%", null, 35);
    qp("MAT-CH", "Fibre length", "mm", 80, null);
    qp("MAT-MS", "Soil contamination", "%", null, 4);

    // ── Simulated land registry ───────────────────────────────────
    const registry: (typeof s.registryRecords.$inferSelect)[] = [];
    let refN = 3100;
    for (const v of VILLAGES) {
      const count = 4;
      for (let i = 0; i < count; i++) {
        const special = v.name === "Pudhupalayam" && i === 0;
        const sv = special ? "124" : String(40 + Math.floor(rnd() * 300));
        const sub = special ? "2A" : pick(["1", "2", "1A", "2B", "3", "1C"]);
        const acres = special ? 3.4 : round(between(1.2, 6.5), 2);
        const lat = v.lat + (i - 1.5) * 0.0062 + between(-0.0012, 0.0012);
        const lng = v.lng + (i % 2 ? 0.0055 : -0.0048) + between(-0.001, 0.001);
        const rec = {
          id: nextId(tx, PREFIX.registry), recordRef: `SIM-RoR/${v.district.slice(0, 3).toUpperCase()}/${refN++}`, state: GEO.state, district: v.district, taluk: v.taluk, village: v.name,
          surveyNumber: sv, subdivision: sub, recordedAreaAcres: acres, holderName: special ? "Muthulakshmi Ravi" : "", landUse: "Wet / garden land (simulated)",
          boundary: parcelPolygon(lat, lng, acres), centroidLat: lat, centroidLng: lng,
        };
        registry.push(rec);
      }
    }

    // ── Farmers, farms, parcels, crops ────────────────────────────
    const farmerIds: string[] = [];
    const farmerMaterial = new Map<string, string>();
    const farmerFarm = new Map<string, string>();
    const farmerLoc = new Map<string, { lat: number; lng: number }>();
    const reserved = new Set([registry[0].id]); // Pudhupalayam 124/2A kept free for the voice / land agent demo
    FARMER_NAMES.forEach((name, i) => {
      const v = VILLAGES[i % VILLAGES.length];
      const regDay = i < 20 ? -400 + i * 12 : -120 + (i - 20) * 14;
      const src = i % 5 === 0 ? "ai_call" : i % 3 === 0 ? "field_team" : i % 4 === 0 ? "admin" : "mobile_app";
      const status = i === 26 ? "pending" : i === 24 ? "inactive" : "active";
      const verification = i >= 25 ? "pending" : i % 7 === 6 ? "pending" : "verified";
      const lat = v.lat + between(-0.008, 0.008), lng = v.lng + between(-0.008, 0.008);
      const { id } = farmersSvc.createFarmer(when(at(regDay, 10)), {
        fullName: name, phone: `+91 9${String(8_400_000_00 + i * 731_771).slice(0, 9)}`, email: i % 4 === 0 ? `${name.split(" ")[0].toLowerCase()}@example.com` : null,
        address: `${10 + i}, ${pick(["Main Road", "Temple Street", "Canal Road", "School Street"])}, ${v.name}`, state: GEO.state, district: v.district, taluk: v.taluk, village: v.name,
        lat, lng, accountStatus: status, registrationSource: src, verificationStatus: verification, registeredAt: at(regDay, 10),
      });
      farmerIds.push(id);
      farmerLoc.set(id, { lat, lng });
      const mat = MATERIALS[i % MATERIALS.length];
      farmerMaterial.set(id, mat.id);
      if (i < 20) {
        const total = round(between(2.5, 8), 1);
        const cult = round(total * between(0.65, 0.95), 1);
        const farm = farmersSvc.createFarm(ctx, { farmerId: id, name: `${name.split(" ")[0]}'s ${mat.crop.toLowerCase()} farm`, village: v.name, lat, lng, totalAreaAcres: total, cultivatedAreaAcres: cult });
        farmerFarm.set(id, farm.id);
        // land parcel: registry match for most, declared / unmatched for some
        const candidates = registry.filter((r) => r.village === v.name && !reserved.has(r.id));
        const reg = i % 6 === 5 ? undefined : candidates[0];
        if (reg) {
          reserved.add(reg.id);
          reg.holderName = i % 8 === 3 ? `${name.split(" ")[0]}'s father (landholder)` : name;
        }
        if (reg) tx.insert(s.registryRecords).values(reg).run();
        const declared = i === 7 ? round((reg?.recordedAreaAcres ?? total) * 1.4, 2) : reg?.recordedAreaAcres ?? total;
        const p = farmersSvc.linkParcel(ctx, {
          farmerId: id, farmId: farm.id, registryRecordId: reg?.id ?? null, surveyNumber: reg?.surveyNumber ?? String(200 + i), subdivision: reg?.subdivision ?? null,
          state: GEO.state, district: v.district, taluk: v.taluk, village: v.name, declaredAreaAcres: declared,
          cultivatedAreaAcres: round(Math.min(cult, reg?.recordedAreaAcres ?? cult), 2), landholderName: reg?.holderName ?? name, farmerConfirmed: i % 9 !== 4,
        });
        if (reg && verification === "verified" && i % 9 !== 4) farmersSvc.setParcelVerification(ctx, p.id, "admin_verified", true);
        if (!reg && i === 11) farmersSvc.setParcelVerification(ctx, p.id, "match_not_found");
        farmersSvc.addCrop(ctx, {
          farmerId: id, parcelId: p.id, cropType: mat.crop, materialTypeId: mat.id, cultivatedAreaAcres: cult, sowingDate: date(-150 + (i % 4) * 10),
          harvestStart: date(-40 + (i % 5) * 8), harvestEnd: date(20 + (i % 5) * 10), estimatedBiomassKg: Math.round(cult * between(2200, 3400)),
        });
      }
    });
    // insert any registry records not yet inserted
    const inserted = new Set(tx.select({ id: s.registryRecords.id }).from(s.registryRecords).all().map((r) => r.id));
    for (const r of registry) if (!inserted.has(r.id)) tx.insert(s.registryRecords).values({ ...r, holderName: r.holderName || pick(FARMER_NAMES).split(" ")[0] + " " + pick(["R", "K", "S", "M"]) }).run();

    // Possible duplicate (same phone as an existing farmer) — kept separate, flagged for review.
    const dupSource = tx.select().from(s.farmers).where(eq(s.farmers.id, farmerIds[3])).get()!;
    farmersSvc.createFarmer(when(at(-6, 15)), { fullName: "Palaniammal Velu", phone: dupSource.phone, state: GEO.state, district: dupSource.district, taluk: dupSource.taluk, village: dupSource.village, registrationSource: "ai_call", accountStatus: "pending", verificationStatus: "unverified" }, { allowDuplicate: true });

    // ── Contracts & official rates ────────────────────────────────
    const contractRate = new Map<string, number>();
    farmerIds.slice(0, 18).forEach((fid, i) => {
      const m = MATERIALS.find((x) => x.id === farmerMaterial.get(fid))!;
      const rate = round(m.rate * between(0.96, 1.08), 2);
      const eff = -395 + i * 12;
      const exp = i === 2 ? -10 : i === 5 || i === 9 ? 18 + i : 120 + i * 9;
      proc.createContract(when(at(eff, 11)), {
        farmerId: fid, materialTypeId: m.id, baseRate: rate, effectiveDate: date(eff), expiryDate: date(exp), minQtyKg: 2000, maxQtyKg: 12000,
        qualityAdjustments: [{ parameter: "Moisture", condition: "> 25%", adjustmentPerKg: -0.15 }, { parameter: "Moisture", condition: "< 15%", adjustmentPerKg: 0.1 }],
        terms: "Seasonal supply agreement. Farmer to keep residue dry and baled where possible. Payment within 15 days of confirmed collection.",
      });
      if (exp > 0) contractRate.set(fid, rate);
    });
    const c4 = tx.select().from(s.supplierContracts).where(eq(s.supplierContracts.farmerId, farmerIds[4])).get();
    if (c4) proc.changeContractRate(when(at(-45, 12)), c4.id, round(c4.baseRate + 0.15, 2), "Annual revision — higher quality baling agreed");
    const officialRate = new Map<string, number>();
    for (const m of MATERIALS) {
      proc.publishRate(when(at(-180, 10)), { materialTypeId: m.id, baseRate: round(m.rate - 0.1, 2), qualityAdj: 0, transportAdj: -0.05, effectiveDate: date(-180) }, "Season opening rate");
      const r = proc.publishRate(when(at(-60, 10)), { materialTypeId: m.id, baseRate: m.rate, qualityAdj: 0.05, transportAdj: -0.05, effectiveDate: date(-60) }, "Mid-season revision");
      officialRate.set(m.id, r.approvedRate);
    }
    ctx.actor = "Demo data seed";

    // ── Workforce & vehicles ──────────────────────────────────────
    const ops = [
      { name: "Selvam Arunachalam", roles: ["field"], location: "Vellanur North", skills: ["Baling", "Weighbridge"] },
      { name: "Priya Dharshini", roles: ["field"], location: "Thenkarai", skills: ["Quality inspection", "Moisture meter"] },
      { name: "Gopi Krishnan", roles: ["field"], location: "Kodaimalai East", skills: ["Heavy vehicle licence"] },
      { name: "Mohammed Rafiq", roles: ["field"], location: "Ponnur", skills: ["Baling", "Heavy vehicle licence"] },
      { name: "Bharathi Sundar", roles: ["field"], location: "Vellanur North", skills: ["Quality inspection"] },
      { name: "Arjun Vel", roles: ["field", "machine"], location: "Plant", skills: ["Pelletiser", "Forklift"] },
      { name: "Siva Shankar", roles: ["machine"], location: "Plant", skills: ["Pelletiser", "Board press"] },
      { name: "Deepa Ravichandran", roles: ["machine"], location: "Plant", skills: ["Decorticator", "Electrical safety"] },
      { name: "Kannan Murthy", roles: ["machine"], location: "Plant", skills: ["Board press", "Hydraulics"] },
      { name: "Yamuna Prakash", roles: ["field"], location: "Thenkarai", skills: ["Baling"], status: "on_leave" },
    ] as const;
    const opIds = ops.map((o, i) => field.createOperator(when(at(-500 + i * 20)), { name: o.name, phone: `+91 9${String(7_120_000_00 + i * 913_337).slice(0, 9)}`, roles: [...o.roles], location: o.location, skills: [...o.skills], status: "status" in o ? o.status : "active", joinedAt: date(-500 + i * 20) }).id);
    const fieldOps = opIds.filter((_, i) => ops[i].roles.includes("field" as never) && !("status" in ops[i]));
    const machineOps = opIds.filter((_, i) => ops[i].roles.includes("machine" as never));
    const vehicles = [
      field.createVehicle(ctx, { regNumber: "TN-38-BK-4412", type: "Tractor + trailer", capacityKg: 4000, homeOperatorId: opIds[0] }).id,
      field.createVehicle(ctx, { regNumber: "TN-33-AF-1290", type: "Light truck", capacityKg: 3000, homeOperatorId: opIds[1] }).id,
      field.createVehicle(ctx, { regNumber: "TN-38-CQ-7781", type: "Medium truck", capacityKg: 6000, homeOperatorId: opIds[2] }).id,
      field.createVehicle(ctx, { regNumber: "TN-36-DL-0547", type: "Tractor + trailer", capacityKg: 4000, homeOperatorId: opIds[3] }).id,
    ];

    // ── Machines, sensors, products, buyers ───────────────────────
    const M = [
      prod.createMachine(when(at(-420)), { name: "Pelletiser Line A", location: "Unit 1 · Bay 1", type: "Pelletiser", installedAt: date(-420), serviceIntervalHours: 250, lastServiceHours: 820, lastServiceDate: date(-70), operatingHours: 820, acquisitionCost: 4_800_000, installationCost: 350_000, salvageValue: 480_000, usefulLifeHours: 30_000, notes: "Specifications are illustrative placeholders until the hardware design is finalised." }).id,
      prod.createMachine(ctx, { name: "Decorticator Unit B", location: "Unit 1 · Bay 2", type: "Fibre extraction", installedAt: date(-380), serviceIntervalHours: 200, lastServiceHours: 640, lastServiceDate: date(-80), operatingHours: 640, acquisitionCost: 3_200_000, installationCost: 220_000, salvageValue: 320_000, usefulLifeHours: 28_000 }).id,
      prod.createMachine(ctx, { name: "Board Press C", location: "Unit 1 · Bay 3", type: "Hydraulic press", installedAt: date(-300), serviceIntervalHours: 180, lastServiceHours: 410, lastServiceDate: date(-95), operatingHours: 410, acquisitionCost: 6_500_000, installationCost: 500_000, salvageValue: 650_000, usefulLifeHours: 32_000 }).id,
    ];
    const sensorDefs = [
      { type: "temperature", label: "Die / chamber temperature", unit: "°C", warnMin: null, warnMax: 95, base: 78, amp: 8 },
      { type: "motor_current", label: "Main motor current", unit: "A", warnMin: null, warnMax: 140, base: 110, amp: 15 },
      { type: "vibration", label: "Bearing vibration", unit: "mm/s", warnMin: null, warnMax: 7.1, base: 3.8, amp: 1.2 },
      { type: "throughput", label: "Feed throughput", unit: "kg/h", warnMin: 250, warnMax: null, base: 560, amp: 90 },
    ];
    const sensorIds: { id: string; machine: number; def: (typeof sensorDefs)[number] }[] = [];
    M.forEach((mid, mi) => sensorDefs.forEach((d) => sensorIds.push({ id: prod.addSensor(ctx, { machineId: mid, type: d.type, label: d.label, unit: d.unit, warnMin: d.warnMin, warnMax: d.warnMax }).id, machine: mi, def: d })));

    const P = [
      com.createProduct(ctx, { name: "Biomass Fuel Pellets (sample)", category: "Fuel products", unit: "kg", description: "Generic sample product — densified biomass pellets. Editable placeholder until the product line is finalised.", productionMethod: "Grinding → conditioning → pelletising", machineType: "Pelletiser", expectedYieldPct: 82, targetPrice: 13 }).id,
      com.createProduct(ctx, { name: "Compressed Fibre Board (sample)", category: "Panel products", unit: "sheet", description: "Generic sample panel product. One sheet ≈ 9 kg input.", productionMethod: "Fibre refining → mat forming → hot pressing", machineType: "Hydraulic press", expectedYieldPct: null, targetPrice: 420 }).id,
      com.createProduct(ctx, { name: "Natural Fibre Bales (sample)", category: "Fibre products", unit: "kg", description: "Generic sample — cleaned natural fibre, baled.", productionMethod: "Decortication → washing → drying → baling", machineType: "Fibre extraction", expectedYieldPct: 68, targetPrice: 24 }).id,
      com.createProduct(ctx, { name: "Fibre Mulch Mats (sample)", category: "Soil products", unit: "mat", description: "Generic sample — needle-punched mulch mat (~2.2 kg input each).", productionMethod: "Decortication → web forming → needling", machineType: "Fibre extraction", expectedYieldPct: null, targetPrice: 95 }).id,
      com.createProduct(ctx, { name: "Biochar Granules (sample)", category: "Soil products", unit: "kg", description: "Planned sample product — not yet in production.", productionMethod: "Pyrolysis (planned)", machineType: "Pyrolysis unit (not installed)", expectedYieldPct: 30, targetPrice: 38, status: "planned" }).id,
    ];
    const productPlan = [
      { product: P[0], machine: 0, materials: ["MAT-RS", "MAT-MS"], perKg: 0.82, kw: 55 },
      { product: P[1], machine: 2, materials: ["MAT-SB"], perKg: 1 / 9, kw: 75 },
      { product: P[2], machine: 1, materials: ["MAT-CH", "MAT-BP"], perKg: 0.66, kw: 40 },
      { product: P[3], machine: 1, materials: ["MAT-CH"], perKg: 1 / 2.2, kw: 40 },
    ];
    const B = [
      com.createBuyer(ctx, { name: "Anand Kumar", organization: "GreenHeat Boilers Ltd. (demo)", contactName: "Anand Kumar", phone: "+91 9840012345", email: "purchase@greenheat.example", address: "SIDCO Industrial Estate (demo)" }).id,
      com.createBuyer(ctx, { name: "Fatima Begum", organization: "EcoPanel Interiors (demo)", contactName: "Fatima Begum", phone: "+91 9884456721", email: "fatima@ecopanel.example", address: "Furniture Park (demo)" }).id,
      com.createBuyer(ctx, { name: "Joseph Mathew", organization: "Kerala Coir Exports (demo)", contactName: "Joseph Mathew", phone: "+91 9447011223", email: "trade@kce.example", address: "Port Road (demo)" }).id,
      com.createBuyer(ctx, { name: "Sangeetha R", organization: "AgroMulch Nurseries (demo)", contactName: "Sangeetha R", phone: "+91 9790034512", email: "orders@agromulch.example", address: "Horticulture Hub (demo)" }).id,
      com.createBuyer(ctx, { name: "Vikram Shah", organization: "Shah Ceramics Kilns (demo)", contactName: "Vikram Shah", phone: "+91 9825098765", email: "vikram@shahceramics.example", address: "Kiln Cluster (demo)", status: "inactive" }).id,
    ];
    const productBuyers: Record<string, string[]> = { [P[0]]: [B[0], B[4]], [P[1]]: [B[1]], [P[2]]: [B[2]], [P[3]]: [B[3]] };

    // ── Spare parts ───────────────────────────────────────────────
    const parts = [
      ["Pellet die ring 6 mm", "Pelletiser Line A", 2, 1, 68_000], ["Roller shell assembly", "Pelletiser Line A", 3, 2, 21_500], ["Decorticator beater blades (set)", "Decorticator Unit B", 1, 2, 14_200],
      ["Drive belt B-78", "All machines", 6, 4, 1_450], ["Hydraulic seal kit", "Board Press C", 2, 1, 9_800], ["Bearing 22216", "All machines", 3, 4, 6_300], ["Platen heater element", "Board Press C", 4, 2, 7_900],
    ] as const;
    for (const p of parts) tx.insert(s.spareParts).values({ id: nextId(tx, PREFIX.part, 3), name: p[0], machineCompat: p[1], qty: p[2], reorderLevel: p[3], unitCost: p[4], lastReplacedAt: date(-60 - p[2] * 7) }).run();

    // ── Historic maintenance (drives maintenance allocation) ──────
    const hm = [
      [0, "Full service — die & rollers", "scheduled", -70, 38_500], [1, "Blade replacement", "repair", -80, 16_800], [2, "Hydraulic oil & seal change", "scheduled", -95, 24_200],
      [0, "Belt alignment inspection", "inspection", -40, 2_100], [1, "Bearing replacement (unplanned)", "repair", -28, 9_400],
    ] as const;
    for (const [mi, task, type, day, cost] of hm) {
      const r = prod.scheduleMaintenance(when(at(day - 3)), { machineId: M[mi], task, type, scheduledDate: date(day), responsible: pick(["Kannan Murthy", "Deepa Ravichandran", "Vendor technician (demo)"]) });
      const mrow = tx.select().from(s.machines).where(eq(s.machines.id, M[mi])).get()!;
      const before = { lastServiceHours: mrow.lastServiceHours, lastServiceDate: mrow.lastServiceDate };
      prod.completeMaintenance(when(at(day, 15)), r.id, { completedAt: at(day, 15), cost, notes: "Completed as planned (demo record)." });
      tx.update(s.machines).set(before).where(eq(s.machines.id, M[mi])).run(); // keep configured service baselines
    }

    // ── Business simulation: procurement → collection → production → sales ──
    const plantDest = PLANT.name;
    const lotsByMaterial = () => tx.select().from(s.inventoryLots).all().filter((l) => l.availableKg > 1);
    const activeFarmers = farmerIds.slice(0, 20).filter((f) => {
      const r = tx.select().from(s.farmers).where(eq(s.farmers.id, f)).get()!;
      return r.accountStatus === "active";
    });

    type OrderPlan = { day: number; mat: string; qty: number; stage: "complete" | "partial" | "scheduled" | "accepted" | "sent" | "awaiting" | "draft" | "delayed"; priority?: string };
    const plans: OrderPlan[] = [
      { day: -112, mat: "MAT-RS", qty: 6000, stage: "complete" },
      { day: -104, mat: "MAT-CH", qty: 5000, stage: "complete" },
      { day: -96, mat: "MAT-SB", qty: 7000, stage: "complete" },
      { day: -86, mat: "MAT-MS", qty: 5000, stage: "complete" },
      { day: -78, mat: "MAT-RS", qty: 8000, stage: "complete", priority: "high" },
      { day: -66, mat: "MAT-CH", qty: 6000, stage: "complete" },
      { day: -58, mat: "MAT-BP", qty: 4000, stage: "complete" },
      { day: -50, mat: "MAT-SB", qty: 6000, stage: "complete" },
      { day: -42, mat: "MAT-RS", qty: 7000, stage: "complete" },
      { day: -34, mat: "MAT-CH", qty: 6500, stage: "complete" },
      { day: -27, mat: "MAT-MS", qty: 6000, stage: "complete" },
      { day: -20, mat: "MAT-SB", qty: 6500, stage: "complete" },
      { day: -14, mat: "MAT-RS", qty: 7500, stage: "partial", priority: "high" },
      { day: -9, mat: "MAT-CH", qty: 5000, stage: "delayed", priority: "urgent" },
      { day: -5, mat: "MAT-MS", qty: 5000, stage: "scheduled" },
      { day: -3, mat: "MAT-BP", qty: 4000, stage: "accepted" },
      { day: -2, mat: "MAT-SB", qty: 6000, stage: "sent" },
      { day: -1, mat: "MAT-RS", qty: 5000, stage: "awaiting" },
      { day: 0, mat: "MAT-CH", qty: 3000, stage: "draft" },
    ];

    let batchCursor = -105;
    let cursorTurn = 0;
    const runProductionUpTo = (dayLimit: number) => {
      while (batchCursor <= dayLimit) {
        cursorTurn++;
        for (const [pi, plan] of productPlan.entries()) {
          const mid = M[plan.machine];
          const lots = lotsByMaterial().filter((l) => plan.materials.includes(l.materialTypeId) && l.receivedAt <= at(batchCursor, 6)).sort((a, b) => (a.receivedAt < b.receivedAt ? -1 : 1));
          const avail = lots.reduce((a, l) => a + l.availableKg, 0);
          // keep a working buffer of raw material in the yard during the last three weeks
          const usable = avail - (batchCursor > -36 ? 3000 : 0);
          if (usable < 2500) continue;
          const m = tx.select().from(s.machines).where(eq(s.machines.id, mid)).get()!;
          if (m.status !== "idle") continue;
          const target = Math.min(usable, Math.round(between(2500, 4200)));
          let left = target;
          const inputs: { lotId: string; qtyKg: number }[] = [];
          for (const l of lots) {
            if (left <= 0) break;
            const q = Math.min(l.availableKg, left);
            inputs.push({ lotId: l.id, qtyKg: round(q) });
            left -= q;
          }
          const op = machineOps[(pi + cursorTurn) % machineOps.length];
          const startH = 7 + Math.floor(rnd() * 3);
          const sh = prod.createShift(when(at(batchCursor, 6)), { operatorId: op, machineId: mid, date: date(batchCursor), startTime: `${String(startH).padStart(2, "0")}:00`, endTime: `${String(startH + 8).padStart(2, "0")}:00`, status: "completed", handoverNotes: pick(["Normal run. Hopper cleaned at end of shift.", "Minor feed blockage cleared at mid-shift.", "No issues. Die temperature stable.", "Moisture slightly high in first lot; adjusted conditioning."]) });
          const inputQty = inputs.reduce((a, i) => a + i.qtyKg, 0);
          const hours = round(inputQty / between(520, 650), 2);
          const start = at(batchCursor, startH, 20);
          const end = new Date(new Date(start).getTime() + hours * 3_600_000).toISOString();
          const { id: bid } = prod.createBatch(when(start), { machineId: mid, operatorId: op, productId: plan.product, shiftId: sh.id, inputs, startAt: start, start: true });
          const missingElectricity = batchCursor > -26 && rnd() < 0.4;
          const kwh = round(hours * plan.kw * between(0.9, 1.1), 1);
          prod.completeBatch(when(end), bid, {
            endAt: end,
            outputQty: Math.floor(inputQty * plan.perKg * between(0.94, 1.03)),
            costs: { transportCost: round(inputQty * 0.35), labourCost: round(hours * 2 * 180), electricityKwh: missingElectricity ? null : kwh, electricityCost: missingElectricity ? null : round(kwh * 8.5), consumablesCost: round(between(900, 2600)), otherCost: rnd() < 0.3 ? round(between(300, 1200)) : 0 },
          });
          // sell some of the output a few days later
          sellFrom(batchCursor + 2 + Math.floor(rnd() * 4), plan.product);
        }
        batchCursor += 4 + Math.floor(rnd() * 3);
      }
    };

    const sellFrom = (day: number, productId: string) => {
      if (day > 0) return;
      const lots = tx.select().from(s.productLots).where(eq(s.productLots.productId, productId)).all().filter((l) => l.availableQty > 0);
      if (!lots.length) return;
      const product = tx.select().from(s.products).where(eq(s.products.id, productId)).get()!;
      const lot = [...lots].sort((a, b) => b.availableQty - a.availableQty)[0];
      const qty = Math.floor(lot.availableQty * between(0.7, 0.95));
      if (qty <= 0) return;
      const buyer = pick(productBuyers[productId] ?? [B[0]]);
      const buyerRow = tx.select().from(s.buyers).where(eq(s.buyers.id, buyer)).get()!;
      if (buyerRow.status !== "active") {
        tx.update(s.buyers).set({ status: "active" }).where(eq(s.buyers.id, buyer)).run();
      }
      const price = round(product.targetPrice * between(0.94, 1.07), 2);
      const so = com.createSalesOrder(when(at(day, 11)), { buyerId: buyer, orderDate: date(day), expectedDelivery: date(day + 5), items: [{ productLotId: lot.id, qty, unitPrice: price }] });
      if (buyerRow.status !== "active") tx.update(s.buyers).set({ status: buyerRow.status }).where(eq(s.buyers.id, buyer)).run();
      if (day < -4) {
        com.setSalesOrderStatus(when(at(day + 3, 10)), so.id, "dispatched");
        com.invoiceSalesOrder(when(at(day + 3, 12)), so.id);
        if (day < -8) com.setSalesOrderStatus(when(at(day + 5, 16)), so.id, "delivered");
        const value = so.value;
        if (day < -20) com.recordBuyerPayment(when(at(day + 18, 12)), { salesOrderId: so.id, amount: value, date: date(day + 18), reference: `NEFT${Math.floor(rnd() * 1e8)}` });
        else if (day < -10) com.recordBuyerPayment(when(at(day + 9, 12)), { salesOrderId: so.id, amount: round(value * 0.5), date: date(day + 9), reference: `NEFT${Math.floor(rnd() * 1e8)}` });
      }
    };

    const farmersFor = (mat: string) => activeFarmers.filter((f) => farmerMaterial.get(f) === mat);
    let opTurn = 0;
    for (const plan of plans) {
      runProductionUpTo(plan.day);
      const o = proc.createOrder(when(at(plan.day, 9, 30)), { materialTypeId: plan.mat, requiredQtyKg: plan.qty, orderDate: date(plan.day), requiredDate: date(plan.day + 10), targetRate: officialRate.get(plan.mat)!, priority: plan.priority ?? "normal", notes: plan.stage === "draft" ? "Draft — awaiting farmer allocation." : null });
      if (plan.stage === "draft") continue;
      const cands = farmersFor(plan.mat);
      const n = Math.min(cands.length, plan.stage === "accepted" || plan.qty > 5500 ? 3 : 2);
      const chosen = [...cands].sort(() => rnd() - 0.5).slice(0, n);
      const per = Math.round(plan.qty / n / 100) * 100;
      const allocs = chosen.map((f) => proc.addAllocation(when(at(plan.day, 10)), { orderId: o.id, farmerId: f, farmId: farmerFarm.get(f) ?? null, allocatedQtyKg: per, agreedRate: contractRate.get(f) ?? officialRate.get(plan.mat)!, estCollectionDate: date(plan.day + 4) }).id);
      proc.setOrderStatus(when(at(plan.day, 10, 30)), o.id, "awaiting_approval", "Submitted for approval");
      if (plan.stage === "awaiting") {
        requestApproval(when(at(plan.day, 10, 31)), { actionType: "procurement_order", title: `Send ${o.id} (${plan.qty / 1000} t ${MATERIALS.find((m) => m.id === plan.mat)!.name}) to farmers`, relatedType: "procurement_order", relatedId: o.id, payload: { orderId: o.id }, supporting: [{ label: "Allocated", value: `${(per * n) / 1000} t across ${n} farmers` }, { label: "Target rate", value: `₹${officialRate.get(plan.mat)}/kg` }] });
        continue;
      }
      ctx.actor = "Karthik Subramaniam";
      proc.sendOrderToFarmers(when(at(plan.day, 12)), o.id);
      ctx.actor = "Demo data seed";
      if (plan.stage === "sent") continue;
      allocs.forEach((a, k) => proc.updateAllocation(when(at(plan.day + 1, 9 + k)), a, "accept", { acceptedQtyKg: per }));
      if (plan.stage === "accepted") continue;
      allocs.forEach((a, k) => {
        const al = tx.select().from(s.orderAllocations).where(eq(s.orderAllocations.id, a)).get()!;
        const op = fieldOps[opTurn++ % fieldOps.length];
        const vehicle = vehicles.find((v) => tx.select().from(s.vehicles).where(eq(s.vehicles.id, v)).get()!.capacityKg >= per) ?? vehicles[2];
        const schedDay = plan.stage === "scheduled" ? 1 : plan.day + 3 + k;
        const asn = field.createAssignment(when(at(plan.day + 2, 15, k)), { orderId: o.id, allocationId: a, farmerId: al.farmerId, farmId: al.farmId, operatorId: op, vehicleId: vehicle, scheduledDate: date(schedDay), scheduledTime: ["07:30", "10:00", "13:30"][k % 3], expectedQtyKg: per, destination: plantDest });
        if (plan.stage === "scheduled") return;
        if (plan.stage === "delayed" && k === 0) {
          field.setAssignmentStatus(when(at(plan.day + 4, 18)), asn.id, "delayed", "Rain at farm — field not accessible; tractor could not enter.");
          return;
        }
        if (plan.stage === "partial" && k === n - 1) return; // still scheduled (in the past → delayed by rule)
        if (plan.stage === "delayed" && k > 0) {
          if (k === 1) field.setAssignmentStatus(when(at(-1, 8)), asn.id, "in_progress");
          return;
        }
        const discrepancy = (plan.day === -42 && k === 1) || (plan.day === -14 && k === 0);
        const net = discrepancy ? per * 0.74 : per * between(0.95, 1.04);
        const tare = round(between(1800, 2600));
        const moisture = round(between(11, plan.day === -66 && k === 0 ? 31 : 23), 1);
        const rejected = moisture > 25 ? round(net * 0.12) : rnd() < 0.25 ? round(net * between(0.01, 0.04)) : 0;
        field.setAssignmentStatus(when(at(schedDay, 7)), asn.id, "in_progress");
        field.completeCollection(when(at(schedDay, 11, 20)), {
          assignmentId: asn.id, arrivalAt: at(schedDay, 8, 5), completedAt: at(schedDay, 11, 15), grossKg: round(net + tare), tareKg: tare, rejectedKg: rejected, moisturePct: moisture,
          inspection: [{ parameter: "Moisture", value: moisture, unit: "%", pass: moisture <= 25 }, { parameter: "Visual contamination", value: null, unit: null, pass: rnd() > 0.1 }],
          farmerConfirmed: !(plan.day === -14 && k === 1), notes: rejected ? "Wet / contaminated portion rejected at farm." : "Collected and loaded without issues.", inspector: tx.select().from(s.operators).where(eq(s.operators.id, op)).get()!.name,
        });
      });
    }
    runProductionUpTo(-1);

    // Recent sales in different states: confirmed (not invoiced), dispatched + invoiced (unpaid)
    for (const [k, plan] of productPlan.entries()) {
      const lots = tx.select().from(s.productLots).where(eq(s.productLots.productId, plan.product)).all().filter((l) => l.availableQty > 5);
      if (!lots.length) continue;
      const lot = [...lots].sort((a, b) => b.availableQty - a.availableQty)[0];
      const product = tx.select().from(s.products).where(eq(s.products.id, plan.product)).get()!;
      const buyer = (productBuyers[plan.product] ?? [B[0]])[0];
      const so = com.createSalesOrder(when(at(-3 + k, 12)), { buyerId: buyer, orderDate: date(-3 + k), expectedDelivery: date(3 + k), items: [{ productLotId: lot.id, qty: Math.floor(lot.availableQty * 0.6), unitPrice: round(product.targetPrice * between(0.97, 1.04), 2) }] });
      if (k % 2 === 0) {
        com.setSalesOrderStatus(when(at(-2 + k, 10)), so.id, "dispatched");
        com.invoiceSalesOrder(ctx, so.id);
      }
    }

    // One batch currently running, one planned for tomorrow
    {
      const lots = lotsByMaterial().filter((l) => ["MAT-RS", "MAT-MS"].includes(l.materialTypeId));
      const m0 = tx.select().from(s.machines).where(eq(s.machines.id, M[0])).get()!;
      if (lots.length && m0.status === "idle") {
        const q = Math.min(lots[0].availableKg, 2200);
        const sh = prod.createShift(when(at(0, 5)), { operatorId: machineOps[1], machineId: M[0], date: date(0), startTime: "06:00", endTime: "14:00", status: "active" });
        prod.createBatch(when(at(0, 6, 10)), { machineId: M[0], operatorId: machineOps[1], productId: P[0], shiftId: sh.id, inputs: [{ lotId: lots[0].id, qtyKg: round(q) }], startAt: at(0, 6, 10), start: true });
      }
      const lots2 = lotsByMaterial().filter((l) => ["MAT-CH", "MAT-BP"].includes(l.materialTypeId));
      if (lots2.length) {
        const sh = prod.createShift(ctx, { operatorId: machineOps[2], machineId: M[1], date: date(1), startTime: "07:00", endTime: "15:00" });
        prod.createBatch(ctx, { machineId: M[1], operatorId: machineOps[2], productId: P[2], shiftId: sh.id, inputs: [{ lotId: lots2[0].id, qtyKg: round(Math.min(lots2[0].availableKg, 1800)) }], startAt: at(1, 7, 15), start: false });
      }
      prod.createShift(ctx, { operatorId: machineOps[3] ?? machineOps[0], machineId: M[2], date: date(1), startTime: "14:00", endTime: "22:00" });
      prod.createShift(ctx, { operatorId: machineOps[0], machineId: M[0], date: date(1), startTime: "06:00", endTime: "14:00", handoverNotes: "Continue pellet run; check die temperature trend." });
    }

    // Overdue / upcoming maintenance
    const m2 = tx.select().from(s.machines).where(eq(s.machines.id, M[2])).get()!;
    tx.update(s.machines).set({ operatingHours: round(m2.lastServiceHours + m2.serviceIntervalHours + 14, 1) }).where(eq(s.machines.id, M[2])).run();
    const m1 = tx.select().from(s.machines).where(eq(s.machines.id, M[1])).get()!;
    tx.update(s.machines).set({ operatingHours: round(m1.lastServiceHours + m1.serviceIntervalHours - 6, 1) }).where(eq(s.machines.id, M[1])).run();
    prod.scheduleMaintenance(when(at(-2)), { machineId: M[0], task: "Quarterly die & roller service", type: "scheduled", scheduledDate: date(5), dueHours: null, responsible: "Siva Shankar" });
    prod.scheduleMaintenance(ctx, { machineId: M[2], task: "Platen heater inspection", type: "inspection", scheduledDate: date(-3), responsible: "Kannan Murthy" });
    prod.scheduleMaintenance(ctx, { machineId: M[1], task: "Blade sharpening at 200 h interval", type: "scheduled", dueHours: m1.lastServiceHours + m1.serviceIntervalHours, responsible: "Deepa Ravichandran" });

    // Simulated sensor history (every 3 h for 6 days) — one vibration excursion on Board Press C
    for (const sn of sensorIds) {
      for (let h = 6 * 24; h >= 0; h -= 3) {
        const t = new Date(base + 9 * 3_600_000 - h * 3_600_000).toISOString();
        let v = sn.def.base + Math.sin(h / 7 + sn.machine) * sn.def.amp * 0.6 + between(-sn.def.amp, sn.def.amp) * 0.4;
        if (sn.machine === 2 && sn.def.type === "vibration" && h <= 9) v = 7.6 + (9 - h) * 0.12;
        prod.recordReading(when(t), sn.id, round(v, sn.def.type === "vibration" ? 2 : 1), t, { raiseException: h === 0 });
      }
    }
    prod.setMachineStatus(when(at(-1, 17)), M[2], "offline", "Taken offline after vibration exceeded the configured warning limit (simulated sensor).");

    // ── Expenses (monthly overheads) ──────────────────────────────
    for (let mth = 4; mth >= 0; mth--) {
      const d = -mth * 30 - 2;
      com.recordExpense(when(at(d)), { category: "electricity", relatedType: "plant", amount: round(between(38_000, 52_000)), date: date(d), description: "Plant base load electricity (non-batch)" });
      com.recordExpense(ctx, { category: "labour", relatedType: "plant", amount: round(between(185_000, 210_000)), date: date(d), description: "Field & plant staff payroll (demo)" });
      com.recordExpense(ctx, { category: "transport", relatedType: "vehicle", relatedId: pick(vehicles), amount: round(between(22_000, 34_000)), date: date(d), description: "Fuel & vehicle running costs" });
      com.recordExpense(ctx, { category: "consumables", amount: round(between(8_000, 15_000)), date: date(d), description: "Lubricants, binding wire, PPE" });
      com.recordExpense(ctx, { category: "other", amount: round(between(12_000, 20_000)), date: date(d), description: "Site rent, insurance & admin" });
    }

    // ── Farmer payments (leave recent credits unpaid; one overdue) ─
    for (const f of farmerIds) {
      const ledger = tx.select().from(s.farmerLedger).where(eq(s.farmerLedger.farmerId, f)).all().filter((l) => l.type === "supply_credit" && l.date < date(-12));
      const overdueFarmer = f === farmerIds[2] || f === farmerIds[8];
      const toPay = ledger.filter((l) => !overdueFarmer || l.date < date(-60));
      const amt = round(toPay.reduce((a, l) => a + l.amount, 0));
      if (amt > 0) com.recordFarmerPayment(when(at(-10, 14)), { farmerId: f, amount: amt, date: date(-10), reference: `UTR${Math.floor(rnd() * 1e10)}` });
    }
    // a pending adjustment awaiting approval
    const adjFarmer = farmerIds[1];
    const adj = com.requestAdjustment(when(at(-3, 12)), { farmerId: adjFarmer, amount: 640, direction: "credit", reason: "Quality bonus — moisture below 15% on last two collections" });
    ctx.actor = "Lakshmi Narayanan";
    ctx.actorType = "admin";
    requestApproval(ctx, { actionType: "financial_adjustment", title: `Quality bonus ₹640 for ${adjFarmer}`, relatedType: "farmer", relatedId: adjFarmer, payload: { ledgerId: adj.id }, supporting: [{ label: "Basis", value: "Contract quality adjustment: +₹0.10/kg when moisture < 15%" }, { label: "Collections", value: "Last two collections, avg moisture 13.2%" }] });
    ctx.actor = "Demo data seed";
    ctx.actorType = "system";
    // unreconciled payment
    tx.insert(s.payments).values({ id: nextId(tx, PREFIX.payment, 5), partyType: "buyer", partyId: B[0], salesOrderId: null, amount: 12_500, date: date(-4), status: "completed", method: "bank_transfer", reference: "NEFT-UNMATCHED-0921", reconciled: false }).run();

    // ── AI call records (simulated) ───────────────────────────────
    const transcripts: Record<string, s.TranscriptLine[]> = {
      new: [
        { speaker: "agent", text: "Vanakkam! This is the FibreFlow assistant. Am I speaking with a farmer interested in selling crop residue?", t: 0 },
        { speaker: "caller", text: "Yes, I have paddy straw after harvest.", t: 6 },
        { speaker: "agent", text: "Could you tell me your name and village?", t: 11 },
        { speaker: "caller", text: "Kumaresan, from Arasur village.", t: 15 },
        { speaker: "agent", text: "Thank you. Roughly how many acres did you harvest?", t: 20 },
        { speaker: "caller", text: "About four acres.", t: 24 },
        { speaker: "agent", text: "I've noted it. Our team will verify your land details and contact you. Thank you!", t: 30 },
      ],
      update: [
        { speaker: "agent", text: "Hello, this is the FibreFlow assistant. I see this number is registered with us. How can I help?", t: 0 },
        { speaker: "caller", text: "My coconut husk will be ready next week, around three tonnes.", t: 7 },
        { speaker: "agent", text: "Noted — about 3 tonnes of coconut husk available from next week. I'll update your availability.", t: 14 },
      ],
      missed: [],
    };
    const callPlan = [
      { day: -60, f: 0, kind: "update", status: "completed", result: "updated" }, { day: -52, f: null, kind: "missed", status: "missed", result: "none" },
      { day: -45, f: 5, kind: "update", status: "completed", result: "updated" }, { day: -38, f: 10, kind: "new", status: "completed", result: "created" },
      { day: -30, f: null, kind: "missed", status: "missed", result: "none" }, { day: -25, f: 15, kind: "new", status: "completed", result: "created" },
      { day: -21, f: 2, kind: "update", status: "completed", result: "updated" }, { day: -16, f: null, kind: "missed", status: "missed", result: "none" },
      { day: -12, f: 20, kind: "new", status: "completed", result: "created" }, { day: -8, f: 12, kind: "update", status: "completed", result: "updated" },
      { day: -6, f: 28, kind: "new", status: "needs_review", result: "review" }, { day: -4, f: 25, kind: "new", status: "needs_review", result: "review" },
      { day: -2, f: 7, kind: "update", status: "completed", result: "updated" }, { day: -1, f: null, kind: "missed", status: "failed", result: "none" },
    ];
    const allFarmers = tx.select().from(s.farmers).all();
    for (const c of callPlan) {
      const fr = c.f != null ? allFarmers[c.f] : undefined;
      tx.insert(s.callRecords).values({
        id: nextId(tx, PREFIX.call), farmerId: fr?.id ?? null, phone: fr?.phone ?? `+91 9${Math.floor(between(100000000, 999999999))}`, callerName: fr?.fullName ?? null,
        startedAt: at(c.day, 8 + Math.floor(rnd() * 9), Math.floor(rnd() * 59)), durationSec: c.status === "missed" || c.status === "failed" ? 0 : Math.floor(between(90, 420)),
        status: c.status, isNewUser: c.kind === "new", transcript: transcripts[c.kind],
        summary: c.kind === "new" ? `New caller ${fr?.fullName ?? ""} from ${fr?.village ?? "unknown village"} registered interest in supplying residue.${c.status === "needs_review" ? " Possible duplicate / incomplete land details — needs administrator review." : ""}` : c.kind === "update" ? `Existing farmer ${fr?.fullName} updated biomass availability.` : c.status === "failed" ? "Call dropped before greeting (simulated network failure)." : "Missed call — no voicemail.",
        extracted: fr ? { name: fr.fullName, village: fr.village, district: fr.district, phone: fr.phone } : null,
        accountResult: c.result, reviewStatus: c.status === "needs_review" ? "pending" : c.kind === "new" ? "reviewed" : "not_required", isSimulated: true,
      }).run();
    }

    // ── Agent activity history & pending approvals ───────────────
    const act = (day: number, h: number, agentKey: string, task: string, result: string, status = "completed", related?: [string, string], approvalId?: string) =>
      tx.insert(s.agentActivities).values({ id: nextId(tx, PREFIX.activity, 5), taskId: nextId(tx, PREFIX.task, 5), agentKey, task, relatedType: related?.[0] ?? null, relatedId: related?.[1] ?? null, startedAt: at(day, h), completedAt: status === "completed" || status === "failed" ? at(day, h, 2) : null, result, status, requiresApproval: !!approvalId, approvalId: approvalId ?? null }).run();
    act(-12, 10, "voice", "Handled simulated inbound farmer call", "Collected name, village and crop details", "completed", ["farmer", allFarmers[20].id]);
    act(-12, 10, "account", "Checked for existing account by phone", "No match — new account created in pending status", "completed", ["farmer", allFarmers[20].id]);
    act(-12, 11, "land", "Searched mock registry for survey number", "1 simulated registry match found", "completed", ["farmer", allFarmers[20].id]);
    act(-6, 15, "account", "Duplicate check on new caller", "Phone matches existing farmer — flagged for review (not merged)", "needs_attention", ["farmer", allFarmers[28].id]);
    act(-5, 9, "dispatch", "Proposed collection schedule for PO with 2 farms", "Assignments created after approval", "completed");
    act(-4, 16, "exceptions", "Scanned operations for anomalies", "3 issues detected, drafts created", "completed");
    act(-3, 9, "finance", "Reconciled buyer payments against invoices", "1 unmatched payment (NEFT-UNMATCHED-0921)", "needs_attention");
    act(-2, 8, "production", "Summarised yesterday's production", "Batches reviewed, 1 batch cost incomplete", "completed");
    act(-1, 7, "maintenance", "Evaluated maintenance rules", "Board Press C exceeded service interval", "completed", ["machine", M[2]]);
    act(-1, 18, "chief", "Generated daily operations brief", "Brief delivered to Operations Manager", "completed");
    act(0, 7, "economics", "Refreshed product profitability snapshot", "Gross margin computed for 4 products", "completed");
    act(-9, 14, "voice", "Attempted outbound reminder call", "Call failed — number unreachable (simulated)", "failed");

    // Price suggestion awaiting approval
    ctx.actor = "Procurement Agent (simulated)";
    ctx.actorType = "agent";
    const priceApr = requestApproval(when(at(-1, 16)), {
      actionType: "price_change", agentKey: "procurement", title: "Raise Coconut husk official rate ₹2.85 → ₹2.94/kg",
      relatedType: "material", relatedId: "MAT-CH",
      payload: { rate: { materialTypeId: "MAT-CH", baseRate: 2.94, qualityAdj: 0.05, transportAdj: -0.05, effectiveDate: date(1) }, reason: "Supply shortfall on coconut husk orders; suggested by rule-based pricing" },
      supporting: [{ label: "Historical average", value: "₹2.81/kg" }, { label: "Supply ÷ demand", value: "0.71 (shortfall)" }, { label: "Change", value: "+3.2% (within ±10% cap)" }],
    });
    act(-1, 16, "procurement", "Suggested official rate change for Coconut husk", "Awaiting administrator approval", "waiting_approval", ["material", "MAT-CH"], priceApr.id);
    const newFarmer = allFarmers[26];
    const accApr = requestApproval(when(at(-4, 11)), { actionType: "farmer_account_review", agentKey: "account", title: `Activate new farmer account ${newFarmer.id} (${newFarmer.fullName})`, relatedType: "farmer", relatedId: newFarmer.id, payload: { farmerId: newFarmer.id }, supporting: [{ label: "Source", value: "Simulated AI call" }, { label: "Land", value: "No registry match yet — pending verification" }] });
    act(-4, 11, "account", `Prepared new account ${newFarmer.id}`, "Awaiting administrator approval", "waiting_approval", ["farmer", newFarmer.id], accApr.id);
    ctx.actor = "Demo data seed";
    ctx.actorType = "system";

    // ── Close out a few historic exceptions with resolutions ─────
    const exs = tx.select().from(s.exceptions).all();
    exs.filter((e) => e.createdAt < at(-30)).forEach((e, i) => {
      tx.update(s.exceptions).set({ status: i % 3 === 0 ? "closed" : "resolved", resolutionNotes: pick(["Verified with farmer by phone; quantity confirmed.", "Re-weighed at plant weighbridge; variance explained by moisture loss.", "Reviewed and accepted by Operations Manager.", "Corrective action recorded."]), assignedTo: pick(["Divya Raghavan", "Meena Krishnan", "Karthik Subramaniam"]) }).where(eq(s.exceptions.id, e.id)).run();
    });
    exs.filter((e) => e.createdAt >= at(-30)).forEach((e, i) => {
      tx.update(s.exceptions).set({ status: ["open", "acknowledged", "in_progress", "open", "waiting"][i % 5], assignedTo: i % 2 ? pick(["Divya Raghavan", "Meena Krishnan", "Rahul Iyer", "Lakshmi Narayanan"]) : null, dueDate: date(2 + (i % 6)) }).where(eq(s.exceptions.id, e.id)).run();
    });
    // overdue farmer payment exception
    com.createException(when(at(-2, 9)), { title: `Farmer payment overdue: ${farmerIds[2]}`, category: "finance", severity: "high", relatedType: "farmer", relatedId: farmerIds[2], description: "Supply credits older than 30 days remain unpaid.", source: "system", ruleKey: `payment_overdue:${farmerIds[2]}`, dueDate: date(3) });
    com.createException(ctx, { title: "Unreconciled buyer payment NEFT-UNMATCHED-0921", category: "finance", severity: "medium", relatedType: "buyer", relatedId: B[0], description: "₹12,500 received without a matching sales order or invoice.", source: "system", ruleKey: "unreconciled:NEFT-UNMATCHED-0921" });
    // run maintenance rules to raise current overdue exception
    for (const f of evaluateMaintenanceRules(tx, date(0))) {
      if (f.ruleKey.startsWith("maintenance_overdue") && !com.openExceptionByRule(ctx, f.ruleKey)) com.createException(when(at(-1, 7)), { title: `Maintenance overdue: ${f.machineName}`, category: "machinery", severity: "high", relatedType: "machine", relatedId: f.machineId, description: f.rule, evidence: f.evidence, source: "system", ruleKey: f.ruleKey });
    }

    // Notifications
    ctx.now = at(0, 7);
    const n = (type: string, title: string, link: string, severity: "info" | "warning" | "critical" | "success") => tx.insert(s.notifications).values({ id: nextId(tx, PREFIX.notification, 5), type, title, body: null, link, severity, read: false, createdAt: at(0, 7, Math.floor(rnd() * 50)) }).run();
    n("pending_payment", "Farmer payment run due — several farmers have pending payables", "/finance?tab=farmers", "info");
    n("collection_delayed", "Collection delayed due to rain (Arasur)", "/dispatch", "warning");
    n("maintenance_due", "Decorticator Unit B service due in ~6 operating hours", "/maintenance", "warning");
  });
}
