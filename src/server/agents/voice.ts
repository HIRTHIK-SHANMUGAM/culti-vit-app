import "server-only";
import { eq } from "drizzle-orm";
import * as s from "@/db/schema";
import { addDays } from "@/lib/utils";
import { farmerPayable } from "@/lib/calc";
import { assert, nextId, PREFIX, type Ctx } from "../core";
import { addCrop, createFarmer, findDuplicates, linkParcel, searchRegistry } from "../services/farmers";
import { requestApproval } from "../services/approvals";
import { agentCtx, inr, logActivity } from "./runtime";

export type VoiceScenario = "new_farmer" | "existing_farmer";
export interface VoiceStep { agent: string; text: string; ok: boolean }

const NEW = { phone: "+91 98765 43210", name: "Muthulakshmi Ravi", village: "Pudhupalayam", survey: "124/2A", declared: 3.5, cultivated: 3.0, crop: "Paddy (rice)", material: "MAT-RS", biomass: 4200 };

/**
 * SIMULATED inbound registration call. The conversation is scripted; every downstream effect
 * (duplicate check, MOCK registry match, pending account, approval) uses the real domain services.
 */
export function runVoiceCall(ctx: Ctx, scenario: VoiceScenario) {
  return scenario === "existing_farmer" ? existingFarmer(ctx) : newFarmer(ctx);
}

function newFarmer(ctx: Ctx) {
  const v = agentCtx(ctx, "voice"), acc = agentCtx(ctx, "account"), land = agentCtx(ctx, "land");
  const steps: VoiceStep[] = [];
  const dups = findDuplicates(ctx, { phone: NEW.phone });
  const reg = searchRegistry(ctx, { village: NEW.village, surveyNumber: NEW.survey })[0];
  assert(reg, "Mock registry record for Pudhupalayam 124/2A not found — reset demo data first");
  const callId = nextId(ctx.db, PREFIX.call);
  const extracted = { name: NEW.name, phone: NEW.phone, village: NEW.village, surveyNumber: NEW.survey, declaredAreaAcres: NEW.declared, cultivatedAreaAcres: NEW.cultivated, crop: NEW.crop, expectedHarvest: addDays(ctx.now.slice(0, 10), 24) };
  const t = (speaker: "agent" | "caller" | "system", text: string, sec: number) => ({ speaker, text, t: sec });

  if (dups.length) {
    const d = dups[0];
    const transcript = [
      t("agent", "Vanakkam, you have reached FibreFlow biomass procurement. May I know your name and village?", 2),
      t("caller", `I am ${NEW.name} from ${NEW.village}. I want to register to sell paddy straw.`, 9),
      t("system", `[Account Agent] Phone ${NEW.phone} already belongs to ${d.fullName} (${d.id}). No new account created.`, 14),
      t("agent", "I can see you are already registered with us. A team member will contact you to update your details.", 20),
    ];
    ctx.db.insert(s.callRecords).values({ id: callId, farmerId: d.id, phone: NEW.phone, callerName: NEW.name, startedAt: ctx.now, durationSec: 96, status: "needs_review", isNewUser: false, transcript, summary: `Caller asked to register but the phone number already belongs to ${d.id}. No duplicate created; flagged for review.`, extracted, accountResult: "review", reviewStatus: "pending", isSimulated: true }).run();
    steps.push({ agent: "Voice Registration Agent", text: "Call answered and registration details captured", ok: true }, { agent: "Farmer Account Agent", text: `Duplicate detected: ${d.id} ${d.fullName} (same phone). No account created — records are never merged automatically.`, ok: false });
    logActivity(v, "voice", `Handled inbound call ${callId} (existing number)`, { related: ["call", callId], result: "Existing account found; flagged for review", status: "needs_attention" });
    logActivity(acc, "account", `Duplicate check on ${NEW.phone}`, { related: ["farmer", d.id], result: `Matches ${d.id} — no new account`, status: "needs_attention" });
    return { scenario: "new_farmer" as const, duplicate: d, callId, farmerId: d.id, parcelId: null, approvalId: null, transcript, extracted, steps, match: null };
  }

  const farmer = createFarmer(acc, { fullName: NEW.name, phone: NEW.phone, state: reg.state, district: reg.district, taluk: reg.taluk, village: reg.village, lat: reg.centroidLat, lng: reg.centroidLng, accountStatus: "pending", registrationSource: "ai_call", verificationStatus: "unverified", notes: `Registered by simulated voice call ${callId}` });
  const diffPct = Math.abs(NEW.declared - reg.recordedAreaAcres) / reg.recordedAreaAcres * 100;
  const parcel = linkParcel(land, { farmerId: farmer.id, registryRecordId: reg.id, surveyNumber: reg.surveyNumber, subdivision: reg.subdivision, state: reg.state, district: reg.district, taluk: reg.taluk, village: reg.village, declaredAreaAcres: NEW.declared, cultivatedAreaAcres: NEW.cultivated, landholderName: reg.holderName, farmerConfirmed: true });
  addCrop(land, { farmerId: farmer.id, parcelId: parcel.id, cropType: NEW.crop, materialTypeId: NEW.material, cultivatedAreaAcres: NEW.cultivated, harvestStart: addDays(ctx.now.slice(0, 10), 24), harvestEnd: addDays(ctx.now.slice(0, 10), 38), estimatedBiomassKg: NEW.biomass });

  const transcript = [
    t("agent", "Vanakkam, you have reached FibreFlow biomass procurement. This is an automated assistant. May I know your name and village?", 2),
    t("caller", `My name is ${NEW.name}. I am from ${NEW.village}.`, 9),
    t("agent", "Thank you. Do you have a survey number for the land where you grow the crop?", 14),
    t("caller", "Yes, survey number 124 slash 2A.", 21),
    t("system", `[Account Agent] Phone ${NEW.phone} checked — no existing farmer account or matching email.`, 24),
    t("system", `[Land Agent] MOCK registry search: ${NEW.village} S.No ${NEW.survey} → ${reg.recordRef}, ${reg.recordedAreaAcres} ac, holder ${reg.holderName}.`, 27),
    t("agent", `I found survey 124/2A in ${NEW.village}, recorded to ${reg.holderName}, about ${reg.recordedAreaAcres} acres. Is this your land?`, 33),
    t("caller", "Yes, that is my land.", 40),
    t("agent", "What crop is grown there, and how much area is cultivated?", 44),
    t("caller", `Paddy, around ${NEW.cultivated} acres. The harvest will be in about three weeks.`, 52),
    t("agent", `Thank you. I have recorded ${NEW.crop} on ${NEW.cultivated} acres with harvest in about 24 days. An administrator will review and activate your account. You will receive an SMS.`, 60),
    t("caller", "Thank you.", 68),
  ];
  ctx.db.insert(s.callRecords).values({ id: callId, farmerId: farmer.id, phone: NEW.phone, callerName: NEW.name, startedAt: ctx.now, durationSec: 214, status: "needs_review", isNewUser: true, transcript, summary: `New caller ${NEW.name} (${NEW.village}) registered by voice. Survey ${NEW.survey} matched to the MOCK registry (${reg.recordedAreaAcres} ac recorded, ${NEW.declared} ac declared, ${diffPct.toFixed(1)}% difference). Pending administrator approval.`, extracted: { ...extracted, registryRecord: reg.recordRef, registryAreaAcres: reg.recordedAreaAcres }, accountResult: "created", reviewStatus: "pending", isSimulated: true }).run();

  const apr = requestApproval(acc, { actionType: "farmer_account_review", agentKey: "account", title: `Activate new farmer account ${farmer.id} (${NEW.name})`, relatedType: "farmer", relatedId: farmer.id, payload: { farmerId: farmer.id, callId, parcelId: parcel.id },
    supporting: [{ label: "Source", value: `Simulated AI call ${callId}` }, { label: "Duplicate check", value: "No existing account with this phone number" }, { label: "Land", value: `S.No ${NEW.survey}, ${NEW.village} matched to MOCK registry ${reg.recordRef} (${reg.recordedAreaAcres} ac; declared ${NEW.declared} ac, ${diffPct.toFixed(1)}% difference). Farmer confirmed on call; not yet admin-verified.` }, { label: "Crop", value: `${NEW.crop}, ${NEW.cultivated} ac, ~${NEW.biomass} kg straw expected` }] });

  steps.push(
    { agent: "Voice Registration Agent", text: `Call answered; captured name, village, survey number, crop and area (${callId})`, ok: true },
    { agent: "Farmer Account Agent", text: `No duplicate found. Created PENDING account ${farmer.id} — not active until approved`, ok: true },
    { agent: "Land Intelligence Agent", text: `Matched S.No ${NEW.survey} to MOCK registry ${reg.recordRef}; area difference ${diffPct.toFixed(1)}% (within 15%). Status: registry match, awaiting admin verification`, ok: true },
    { agent: "Farmer Account Agent", text: `Approval ${apr.id} requested to activate the account`, ok: true },
  );
  logActivity(v, "voice", `Handled inbound registration call ${callId}`, { related: ["call", callId], result: `Captured details for ${NEW.name}; needs review`, status: "completed" });
  logActivity(acc, "account", `Prepared pending account ${farmer.id}`, { related: ["farmer", farmer.id], result: "Awaiting administrator approval", status: "waiting_approval", approvalId: apr.id });
  logActivity(land, "land", `Matched survey ${NEW.survey} (${NEW.village}) to mock registry`, { related: ["land_parcel", parcel.id], result: `${reg.recordRef}; ${diffPct.toFixed(1)}% area difference`, status: "completed" });
  return { scenario: "new_farmer" as const, duplicate: null, callId, farmerId: farmer.id, parcelId: parcel.id, approvalId: apr.id, transcript, extracted, steps, match: { recordRef: reg.recordRef, holder: reg.holderName, recordedAcres: reg.recordedAreaAcres, declaredAcres: NEW.declared, diffPct: Math.round(diffPct * 10) / 10, village: reg.village, survey: NEW.survey } };
}

function existingFarmer(ctx: Ctx) {
  const v = agentCtx(ctx, "voice"), acc = agentCtx(ctx, "account");
  const f = ctx.db.select().from(s.farmers).where(eq(s.farmers.accountStatus, "active")).all().find((x) => x.registrationSource !== "ai_call") ?? ctx.db.select().from(s.farmers).get();
  assert(f, "No farmers available");
  const ledger = farmerPayable(ctx.db.select().from(s.farmerLedger).where(eq(s.farmerLedger.farmerId, f.id)).all());
  const callId = nextId(ctx.db, PREFIX.call);
  const t = (speaker: "agent" | "caller" | "system", text: string, sec: number) => ({ speaker, text, t: sec });
  const transcript = [
    t("agent", "Vanakkam, you have reached FibreFlow biomass procurement. How can I help?", 2),
    t("caller", `This is ${f.fullName} from ${f.village}. Has my payment for the last collection been made?`, 8),
    t("system", `[Account Agent] Phone ${f.phone} matched existing account ${f.id}. Reading ledger.`, 12),
    t("agent", ledger.pending > 0.5 ? `Your account shows ${inr(ledger.pending)} still pending. Payments are released after approval by our finance team.` : "Your account is fully settled. There is nothing pending.", 20),
    t("caller", "Thank you, that is all.", 27),
  ];
  const summary = `Existing farmer ${f.fullName} (${f.id}) asked about payment. Pending balance ${inr(ledger.pending)}. No account changes.`;
  ctx.db.insert(s.callRecords).values({ id: callId, farmerId: f.id, phone: f.phone, callerName: f.fullName, startedAt: ctx.now, durationSec: 74, status: "completed", isNewUser: false, transcript, summary, extracted: { name: f.fullName, village: f.village, intent: "payment_status", pendingBalance: Math.round(ledger.pending) }, accountResult: "none", reviewStatus: "not_required", isSimulated: true }).run();
  logActivity(v, "voice", `Handled inbound call ${callId} (payment enquiry)`, { related: ["call", callId], result: summary });
  logActivity(acc, "account", `Matched caller to existing account ${f.id}`, { related: ["farmer", f.id], result: "Existing farmer — no new account" });
  return { scenario: "existing_farmer" as const, duplicate: { id: f.id, fullName: f.fullName }, callId, farmerId: f.id, parcelId: null, approvalId: null, transcript, extracted: { name: f.fullName, village: f.village, intent: "payment_status", pendingBalance: Math.round(ledger.pending) }, steps: [{ agent: "Voice Registration Agent", text: `Call answered (${callId}); intent: payment status`, ok: true }, { agent: "Farmer Account Agent", text: `Existing account ${f.id} matched by phone — no duplicate created`, ok: true }], match: null };
}
