import { and, eq, like, ne, or, sql } from "drizzle-orm";
import * as s from "@/db/schema";
import { assert, audit, diff, event, nextId, notify, PREFIX, type Ctx } from "../core";

export interface FarmerInput {
  fullName: string;
  phone: string;
  email?: string | null;
  address?: string | null;
  state: string;
  district: string;
  taluk: string;
  village: string;
  lat?: number | null;
  lng?: number | null;
  accountStatus?: string;
  registrationSource: string;
  verificationStatus?: string;
  notes?: string | null;
  registeredAt?: string;
}

export const normalizePhone = (p: string) => p.replace(/[^\d]/g, "").slice(-10);

/** Duplicate detection: exact phone match, or same email. Similar names alone never count. */
export function findDuplicates(ctx: Pick<Ctx, "db">, input: { phone: string; email?: string | null }, excludeId?: string) {
  const phone = normalizePhone(input.phone);
  // Stored numbers may be formatted ("+91 98765 43210"), so compare with separators stripped.
  const stripped = sql`replace(replace(replace(replace(${s.farmers.phone}, ' ', ''), '-', ''), '(', ''), ')', '')`;
  const conds = [sql`${stripped} like ${`%${phone}`}`];
  if (input.email) conds.push(eq(s.farmers.email, input.email));
  const rows = ctx.db
    .select({ id: s.farmers.id, fullName: s.farmers.fullName, phone: s.farmers.phone, village: s.farmers.village, email: s.farmers.email })
    .from(s.farmers)
    .where(excludeId ? and(or(...conds), ne(s.farmers.id, excludeId)) : or(...conds))
    .all();
  return rows.map((r) => ({ ...r, reason: normalizePhone(r.phone) === phone ? "Same phone number" : "Same email address" }));
}

export function createFarmer(ctx: Ctx, input: FarmerInput, opts: { allowDuplicate?: boolean } = {}) {
  const dups = findDuplicates(ctx, input);
  assert(opts.allowDuplicate || dups.length === 0, `Possible duplicate of ${dups.map((d) => `${d.id} (${d.reason})`).join(", ")}`);
  const id = nextId(ctx.db, PREFIX.farmer);
  const row = {
    id,
    fullName: input.fullName.trim(),
    phone: input.phone.trim(),
    email: input.email || null,
    address: input.address || null,
    state: input.state,
    district: input.district,
    taluk: input.taluk,
    village: input.village,
    lat: input.lat ?? null,
    lng: input.lng ?? null,
    registeredAt: input.registeredAt ?? ctx.now,
    accountStatus: input.accountStatus ?? "active",
    registrationSource: input.registrationSource,
    verificationStatus: input.verificationStatus ?? "unverified",
    notes: input.notes ?? null,
    isDemo: ctx.actorType === "system",
    updatedAt: ctx.now,
  };
  ctx.db.insert(s.farmers).values(row).run();
  audit(ctx, "farmer.create", "farmer", id, null, { fullName: row.fullName, phone: row.phone, village: row.village });
  event(ctx, "farmer_registered", `New farmer registered: ${row.fullName}`, `${row.village}, ${row.district} · via ${row.registrationSource.replace("_", " ")}`, `/farmers/${id}`);
  if (dups.length) {
    createDuplicateException(ctx, id, dups);
  }
  return { id, duplicates: dups };
}

function createDuplicateException(ctx: Ctx, id: string, dups: ReturnType<typeof findDuplicates>) {
  const exId = nextId(ctx.db, PREFIX.exception);
  ctx.db
    .insert(s.exceptions)
    .values({
      id: exId,
      title: `Possible duplicate farmer ${id}`,
      category: "farmer_land",
      severity: "medium",
      relatedType: "farmer",
      relatedId: id,
      description: `Farmer ${id} shares identifiers with ${dups.map((d) => d.id).join(", ")}. Records were NOT merged automatically.`,
      evidence: Object.fromEntries(dups.map((d) => [d.id, d.reason])),
      createdAt: ctx.now,
      status: "open",
      source: "system",
      ruleKey: "duplicate_farmer",
    })
    .run();
}

export function updateFarmer(ctx: Ctx, id: string, patch: Partial<FarmerInput>) {
  const before = ctx.db.select().from(s.farmers).where(eq(s.farmers.id, id)).get();
  assert(before, "Farmer not found");
  if (patch.phone && normalizePhone(patch.phone) !== normalizePhone(before.phone)) {
    const dups = findDuplicates(ctx, { phone: patch.phone }, id);
    assert(dups.length === 0, `Phone number already used by ${dups.map((d) => d.id).join(", ")}`);
  }
  const d = diff(before as unknown as Record<string, unknown>, patch as Record<string, unknown>);
  if (!d.changed) return { id };
  ctx.db.update(s.farmers).set({ ...patch, updatedAt: ctx.now }).where(eq(s.farmers.id, id)).run();
  audit(ctx, "farmer.update", "farmer", id, d.before, d.after);
  return { id };
}

export interface FarmInput {
  farmerId: string;
  name: string;
  village: string;
  lat: number;
  lng: number;
  totalAreaAcres: number;
  cultivatedAreaAcres: number;
}
export function createFarm(ctx: Ctx, input: FarmInput) {
  assert(input.cultivatedAreaAcres <= input.totalAreaAcres, "Cultivated area cannot exceed total area");
  const id = nextId(ctx.db, PREFIX.farm);
  ctx.db.insert(s.farms).values({ id, ...input, status: "active", isDemo: ctx.actorType === "system" }).run();
  audit(ctx, "farm.create", "farm", id, null, { ...input });
  return { id };
}

export interface RegistryQuery {
  district?: string;
  taluk?: string;
  village?: string;
  surveyNumber?: string;
  holderName?: string;
}
/** Searches the SIMULATED land registry. */
export function searchRegistry(ctx: Pick<Ctx, "db">, q: RegistryQuery) {
  const conds = [];
  if (q.district) conds.push(eq(s.registryRecords.district, q.district));
  if (q.taluk) conds.push(eq(s.registryRecords.taluk, q.taluk));
  if (q.village) conds.push(eq(s.registryRecords.village, q.village));
  if (q.surveyNumber) {
    const [sv, sub] = q.surveyNumber.split("/");
    conds.push(eq(s.registryRecords.surveyNumber, sv.trim()));
    if (sub) conds.push(eq(s.registryRecords.subdivision, sub.trim().toUpperCase()));
  }
  if (q.holderName) conds.push(like(s.registryRecords.holderName, `%${q.holderName}%`));
  const rows = ctx.db.select().from(s.registryRecords).where(conds.length ? and(...conds) : undefined).all();
  const linked = new Set(
    ctx.db.select({ r: s.landParcels.registryRecordId }).from(s.landParcels).all().map((x) => x.r),
  );
  return rows.map((r) => ({ ...r, alreadyLinked: linked.has(r.id) }));
}

export interface ParcelInput {
  farmerId: string;
  farmId?: string | null;
  registryRecordId?: string | null;
  surveyNumber: string;
  subdivision?: string | null;
  state: string;
  district: string;
  taluk: string;
  village: string;
  declaredAreaAcres?: number | null;
  cultivatedAreaAcres?: number | null;
  landholderName?: string | null;
  farmerConfirmed?: boolean;
}

/** Links a parcel to a farmer. If a registry record is supplied, its boundary & area are copied as a MOCK match. */
export function linkParcel(ctx: Ctx, input: ParcelInput) {
  let reg: typeof s.registryRecords.$inferSelect | undefined;
  if (input.registryRecordId) {
    reg = ctx.db.select().from(s.registryRecords).where(eq(s.registryRecords.id, input.registryRecordId)).get();
    assert(reg, "Registry record not found");
    const existing = ctx.db.select().from(s.landParcels).where(eq(s.landParcels.registryRecordId, reg.id)).get();
    assert(!existing || existing.farmerId === input.farmerId, `Registry record already linked to farmer ${existing?.farmerId}`);
  }
  if (input.cultivatedAreaAcres && (reg?.recordedAreaAcres ?? input.declaredAreaAcres)) {
    const cap = reg?.recordedAreaAcres ?? input.declaredAreaAcres ?? Infinity;
    assert(input.cultivatedAreaAcres <= cap * 1.0001, "Cultivated area cannot exceed the recorded / declared parcel area");
  }
  const id = nextId(ctx.db, PREFIX.parcel);
  const status = reg ? (input.farmerConfirmed ? "mock_registry_match" : "pending_verification") : "farmer_declared";
  ctx.db
    .insert(s.landParcels)
    .values({
      id,
      farmerId: input.farmerId,
      farmId: input.farmId ?? null,
      registryRecordId: reg?.id ?? null,
      surveyNumber: input.surveyNumber,
      subdivision: input.subdivision ?? null,
      state: input.state,
      district: input.district,
      taluk: input.taluk,
      village: input.village,
      registeredAreaAcres: reg?.recordedAreaAcres ?? null,
      registryAreaAcres: reg?.recordedAreaAcres ?? null,
      declaredAreaAcres: input.declaredAreaAcres ?? null,
      cultivatedAreaAcres: input.cultivatedAreaAcres ?? null,
      landholderName: input.landholderName ?? reg?.holderName ?? null,
      boundary: reg?.boundary ?? null,
      centroidLat: reg?.centroidLat ?? null,
      centroidLng: reg?.centroidLng ?? null,
      dataSource: reg ? "mock_registry" : "farmer_declared",
      verificationStatus: status,
      farmerConfirmed: !!input.farmerConfirmed,
      createdAt: ctx.now,
      isDemo: ctx.actorType === "system",
    })
    .run();
  audit(ctx, "parcel.link", "land_parcel", id, null, { farmerId: input.farmerId, registryRecordId: reg?.id ?? null, status });
  if (reg) event(ctx, "land_matched", `Land record matched: S.No ${reg.surveyNumber}${reg.subdivision ? "/" + reg.subdivision : ""}`, `${reg.village} · ${reg.recordedAreaAcres} ac · SIMULATED registry`, `/farmers/${input.farmerId}?tab=land`);
  // Discrepancy rule: declared vs registry area differs > 15 %
  if (reg && input.declaredAreaAcres && Math.abs(input.declaredAreaAcres - reg.recordedAreaAcres) / reg.recordedAreaAcres > 0.15) {
    ctx.db
      .insert(s.exceptions)
      .values({
        id: nextId(ctx.db, PREFIX.exception),
        title: `Land-area discrepancy on ${id}`,
        category: "farmer_land",
        severity: "medium",
        relatedType: "land_parcel",
        relatedId: id,
        description: `Farmer-declared area (${input.declaredAreaAcres} ac) differs from mock registry area (${reg.recordedAreaAcres} ac) by more than 15%.`,
        evidence: { declared: input.declaredAreaAcres, registry: reg.recordedAreaAcres },
        createdAt: ctx.now,
        status: "open",
        source: "system",
        ruleKey: "land_area_discrepancy",
      })
      .run();
  }
  return { id, status };
}

export function setParcelVerification(ctx: Ctx, id: string, verificationStatus: string, farmerConfirmed?: boolean) {
  const before = ctx.db.select().from(s.landParcels).where(eq(s.landParcels.id, id)).get();
  assert(before, "Parcel not found");
  const patch: Partial<typeof before> = { verificationStatus };
  if (farmerConfirmed !== undefined) patch.farmerConfirmed = farmerConfirmed;
  ctx.db.update(s.landParcels).set(patch).where(eq(s.landParcels.id, id)).run();
  audit(ctx, "parcel.verify", "land_parcel", id, { verificationStatus: before.verificationStatus }, { verificationStatus });
  if (verificationStatus === "admin_verified") {
    const farmer = ctx.db.select().from(s.farmers).where(eq(s.farmers.id, before.farmerId)).get();
    if (farmer && farmer.verificationStatus !== "verified") {
      ctx.db.update(s.farmers).set({ verificationStatus: "verified", accountStatus: farmer.accountStatus === "pending" ? "active" : farmer.accountStatus, updatedAt: ctx.now }).where(eq(s.farmers.id, farmer.id)).run();
      audit(ctx, "farmer.verify", "farmer", farmer.id, { verificationStatus: farmer.verificationStatus }, { verificationStatus: "verified" });
    }
  }
  return { id };
}

export interface CropInput {
  farmerId: string;
  parcelId?: string | null;
  cropType: string;
  materialTypeId?: string | null;
  cultivatedAreaAcres: number;
  sowingDate?: string | null;
  harvestStart?: string | null;
  harvestEnd?: string | null;
  estimatedBiomassKg: number;
}
export function addCrop(ctx: Ctx, input: CropInput) {
  assert(input.estimatedBiomassKg >= 0 && input.cultivatedAreaAcres > 0, "Quantities must be positive");
  const id = nextId(ctx.db, PREFIX.crop);
  ctx.db.insert(s.cropRecords).values({ id, ...input, isDemo: ctx.actorType === "system" }).run();
  audit(ctx, "crop.create", "crop_record", id, null, { ...input });
  return { id };
}

export function markCallReviewed(ctx: Ctx, callId: string) {
  const c = ctx.db.select().from(s.callRecords).where(eq(s.callRecords.id, callId)).get();
  assert(c, "Call not found");
  ctx.db.update(s.callRecords).set({ reviewStatus: "reviewed", status: c.status === "needs_review" ? "completed" : c.status }).where(eq(s.callRecords.id, callId)).run();
  audit(ctx, "call.review", "call_record", callId, { reviewStatus: c.reviewStatus }, { reviewStatus: "reviewed" });
  notify(ctx, "call_reviewed", `Call ${callId} reviewed`, { link: `/calls/${callId}`, severity: "success" });
}
