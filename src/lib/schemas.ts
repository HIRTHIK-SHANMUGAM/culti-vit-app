/**
 * Zod schemas shared by client forms (react-hook-form) and server actions.
 * The server re-validates every payload with the same schema inside `runAction`.
 */
import { z } from "zod";

const blankToNull = (v: unknown) => (v === "" || v === undefined || v === null || (typeof v === "number" && Number.isNaN(v)) ? null : v);
export const optNum = z.preprocess(blankToNull, z.coerce.number().nullable());
export const optNonNeg = z.preprocess(blankToNull, z.coerce.number().min(0, "Cannot be negative").nullable());
export const posNum = (label = "Value") => z.coerce.number({ error: `${label} is required` }).refine((n) => Number.isFinite(n) && n > 0, `${label} must be greater than zero`);
export const nonNeg = (label = "Value") => z.coerce.number({ error: `${label} is required` }).refine((n) => Number.isFinite(n) && n >= 0, `${label} cannot be negative`);
export const optStr = z.preprocess((v) => (v === "" ? null : v), z.string().trim().nullable().optional());
export const reqStr = (label: string, min = 1) => z.string({ error: `${label} is required` }).trim().min(min, min > 1 ? `${label} must be at least ${min} characters` : `${label} is required`);
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date");
export const hhmm = z.string().regex(/^\d{2}:\d{2}$/, "Enter a valid time");
export const id = z.string().min(1);
export const reason = z.string().trim().min(5, "Please give a reason (at least 5 characters)");

// ───────── Farmers & land ─────────
export const FarmerSchema = z.object({
  fullName: reqStr("Full name", 3),
  phone: z.string().trim().regex(/^(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}$/, "Enter a valid 10-digit Indian mobile number"),
  email: z.preprocess((v) => (v === "" ? null : v), z.string().email("Invalid email").nullable().optional()),
  address: optStr,
  state: reqStr("State"),
  district: reqStr("District"),
  taluk: reqStr("Taluk"),
  village: reqStr("Village"),
  accountStatus: z.enum(["active", "inactive", "pending", "suspended"]).default("active"),
  registrationSource: z.enum(["mobile_app", "ai_call", "field_team", "admin"]).default("admin"),
  notes: optStr,
  allowDuplicate: z.boolean().optional(),
});
export const FarmerUpdateSchema = FarmerSchema.partial().extend({ id });

export const FarmSchema = z.object({ farmerId: id, name: reqStr("Farm name"), village: reqStr("Village"), totalAreaAcres: posNum("Total area"), cultivatedAreaAcres: nonNeg("Cultivated area") })
  .refine((v) => v.cultivatedAreaAcres <= v.totalAreaAcres, { message: "Cultivated area cannot exceed total area", path: ["cultivatedAreaAcres"] });

export const RegistrySearchSchema = z.object({ district: optStr, taluk: optStr, village: optStr, surveyNumber: optStr, holderName: optStr });
export const ParcelSchema = z.object({
  farmerId: id, farmId: optStr, registryRecordId: optStr, surveyNumber: reqStr("Survey number"), subdivision: optStr,
  state: z.string().default("Tamil Nadu"), district: reqStr("District"), taluk: reqStr("Taluk"), village: reqStr("Village"),
  declaredAreaAcres: optNonNeg, cultivatedAreaAcres: optNonNeg, landholderName: optStr, farmerConfirmed: z.boolean().optional(),
});
export const CropSchema = z.object({
  farmerId: id, parcelId: optStr, cropType: reqStr("Crop"), materialTypeId: optStr, cultivatedAreaAcres: posNum("Area"),
  sowingDate: optStr, harvestStart: optStr, harvestEnd: optStr, estimatedBiomassKg: nonNeg("Estimated biomass"),
});

// ───────── Procurement ─────────
export const OrderSchema = z.object({
  materialTypeId: reqStr("Material"), requiredQtyKg: posNum("Required quantity"), requiredDate: isoDate, targetRate: posNum("Target rate"),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"), notes: optStr,
});
export const AllocationSchema = z.object({ orderId: id, farmerId: reqStr("Farmer"), farmId: optStr, allocatedQtyKg: posNum("Quantity"), agreedRate: posNum("Rate"), estCollectionDate: optStr });
export const AllocationUpdateSchema = z.object({ id, action: z.enum(["accept", "decline", "cancel", "reschedule"]), acceptedQtyKg: optNum, estCollectionDate: optStr, note: optStr });
export const ContractSchema = z.object({
  farmerId: reqStr("Farmer"), materialTypeId: reqStr("Material"), baseRate: posNum("Base rate"), effectiveDate: isoDate, expiryDate: isoDate,
  minQtyKg: optNonNeg, maxQtyKg: optNonNeg, terms: optStr, moisturePenalty: optNonNeg,
}).refine((v) => v.expiryDate > v.effectiveDate, { message: "Expiry must be after the effective date", path: ["expiryDate"] })
  .refine((v) => v.minQtyKg == null || v.maxQtyKg == null || v.maxQtyKg >= v.minQtyKg, { message: "Max must be ≥ min", path: ["maxQtyKg"] });
export const RateChangeSchema = z.object({ contractId: id, newRate: posNum("New rate"), reason });
export const RateSchema = z.object({ materialTypeId: reqStr("Material"), region: z.string().default("All regions"), baseRate: posNum("Base rate"), qualityAdj: z.coerce.number().default(0), transportAdj: z.coerce.number().default(0), effectiveDate: isoDate, reason });

// ───────── Field ─────────
export const OperatorSchema = z.object({ name: reqStr("Name", 3), phone: reqStr("Phone", 10), field: z.boolean().default(false), machine: z.boolean().default(false), location: reqStr("Base location"), skills: optStr, status: z.enum(["active", "on_leave", "inactive"]).default("active") })
  .refine((v) => v.field || v.machine, { message: "Select at least one role", path: ["field"] });
export const VehicleSchema = z.object({ regNumber: reqStr("Registration number", 4), type: reqStr("Type"), capacityKg: posNum("Capacity"), homeOperatorId: optStr });
export const AssignmentSchema = z.object({
  orderId: id, allocationId: optStr, farmerId: id, farmId: optStr, operatorId: reqStr("Operator"), vehicleId: reqStr("Vehicle"),
  scheduledDate: isoDate, scheduledTime: hhmm, expectedQtyKg: posNum("Expected quantity"), destination: z.string().default("Processing Unit 1"),
});
export const CompletionSchema = z.object({
  assignmentId: id, arrivalAt: z.string().min(10, "Arrival time required"), completedAt: z.string().min(10, "Completion time required"),
  grossKg: posNum("Gross weight"), tareKg: nonNeg("Tare weight"), rejectedKg: nonNeg("Rejected weight"), moisturePct: optNonNeg,
  foreignMatterPct: optNonNeg, farmerConfirmed: z.boolean().default(false), notes: optStr,
}).refine((v) => v.grossKg > v.tareKg, { message: "Gross must exceed tare", path: ["grossKg"] })
  .refine((v) => v.rejectedKg <= v.grossKg - v.tareKg, { message: "Rejected cannot exceed net weight", path: ["rejectedKg"] })
  .refine((v) => v.completedAt >= v.arrivalAt, { message: "Completion must be after arrival", path: ["completedAt"] });

// ───────── Inventory / production ─────────
export const LotAdjustSchema = z.object({ lotId: id, deltaKg: z.coerce.number().refine((n) => n !== 0 && Number.isFinite(n), "Enter a non-zero adjustment"), reason });
export const MachineSchema = z.object({
  name: reqStr("Name"), location: reqStr("Location"), type: reqStr("Type"), installedAt: isoDate, serviceIntervalHours: posNum("Service interval"),
  acquisitionCost: nonNeg("Acquisition cost"), installationCost: nonNeg("Installation cost"), salvageValue: nonNeg("Salvage value"), usefulLifeHours: posNum("Useful life"), notes: optStr,
});
export const MachineStatusSchema = z.object({ machineId: id, status: z.enum(["running", "idle", "offline", "maintenance", "down"]), reason: optStr });
export const SensorSchema = z.object({ machineId: id, type: reqStr("Type"), label: reqStr("Label"), unit: reqStr("Unit"), warnMin: optNum, warnMax: optNum });
export const ShiftSchema = z.object({ operatorId: reqStr("Operator"), machineId: reqStr("Machine"), date: isoDate, startTime: hhmm, endTime: hhmm, handoverNotes: optStr });
export const ShiftUpdateSchema = z.object({ id, status: z.enum(["scheduled", "active", "completed", "missed"]).optional(), issues: optStr, handoverNotes: optStr });
export const BatchSchema = z.object({
  machineId: reqStr("Machine"), operatorId: reqStr("Operator"), productId: reqStr("Product"), shiftId: optStr, startAt: z.string().min(10), start: z.boolean().default(false), notes: optStr,
  inputs: z.array(z.object({ lotId: id, qtyKg: posNum("Quantity") })).min(1, "Select at least one inventory lot"),
});
export const BatchCostSchema = z.object({ transportCost: optNonNeg, labourCost: optNonNeg, electricityKwh: optNonNeg, electricityCost: optNonNeg, consumablesCost: optNonNeg, otherCost: optNonNeg });
export const BatchCompleteSchema = BatchCostSchema.extend({ batchId: id, endAt: z.string().min(10), outputQty: posNum("Output quantity"), notes: optStr });
export const MaintenanceSchema = z.object({ machineId: reqStr("Machine"), task: reqStr("Task", 3), type: z.enum(["scheduled", "repair", "inspection"]).default("scheduled"), scheduledDate: optStr, dueHours: optNonNeg, responsible: optStr, notes: optStr });
export const MaintenanceCompleteSchema = z.object({ id, completedAt: isoDate, cost: nonNeg("Cost"), responsible: optStr, notes: optStr, partId: optStr, partQty: optNonNeg });
export const SpareAdjustSchema = z.object({ partId: id, delta: z.coerce.number().refine((n) => n !== 0, "Enter a non-zero change"), reason });

// ───────── Commerce ─────────
export const ProductSchema = z.object({
  name: reqStr("Name", 3), category: reqStr("Category"), unit: reqStr("Unit"), description: optStr, productionMethod: optStr, machineType: optStr,
  expectedYieldPct: optNonNeg, targetPrice: posNum("Target price"), status: z.enum(["active", "planned", "discontinued"]).default("active"),
});
export const BuyerSchema = z.object({ name: reqStr("Name"), organization: reqStr("Organisation"), contactName: optStr, phone: optStr, email: z.preprocess((v) => (v === "" ? null : v), z.string().email("Invalid email").nullable().optional()), address: optStr });
export const SalesOrderSchema = z.object({
  buyerId: reqStr("Buyer"), expectedDelivery: optStr, notes: optStr, status: z.enum(["draft", "confirmed"]).default("confirmed"),
  items: z.array(z.object({ productLotId: reqStr("Product lot"), qty: posNum("Quantity"), unitPrice: posNum("Unit price") })).min(1, "Add at least one line"),
});
export const BuyerPaymentSchema = z.object({ salesOrderId: id, amount: posNum("Amount"), date: isoDate, reference: optStr, method: z.string().default("bank_transfer") });
export const FarmerPaymentSchema = z.object({ farmerId: reqStr("Farmer"), amount: posNum("Amount"), date: isoDate, reference: optStr, method: z.string().default("bank_transfer"), note: optStr });
export const AdjustmentSchema = z.object({ farmerId: reqStr("Farmer"), amount: posNum("Amount"), direction: z.enum(["credit", "debit"]), reason, collectionId: optStr });
export const ExpenseSchema = z.object({ category: reqStr("Category"), amount: posNum("Amount"), date: isoDate, description: reqStr("Description", 3), relatedType: optStr, relatedId: optStr, isEstimate: z.boolean().default(false) });

// ───────── Exceptions & approvals ─────────
export const ExceptionSchema = z.object({
  title: reqStr("Title", 5), category: z.enum(["farmer_land", "procurement", "collection", "inventory", "machinery", "finance", "ai"]), severity: z.enum(["low", "medium", "high", "critical"]),
  description: reqStr("Description", 5), relatedType: optStr, relatedId: optStr, assignedTo: optStr, dueDate: optStr,
});
export const ExceptionUpdateSchema = z.object({ id, status: z.string().optional(), assignedTo: optStr, severity: z.string().optional(), resolutionNotes: optStr, dueDate: optStr, confirmed: z.boolean().optional() });
export const ApprovalDecisionSchema = z.object({ id, decision: z.enum(["approved", "rejected", "changes_requested"]), notes: optStr })
  .refine((v) => v.decision === "approved" || (v.notes ?? "").trim().length >= 5, { message: "Explain the reason (at least 5 characters)", path: ["notes"] });
