/**
 * FibreFlow central database schema (SQLite via Drizzle ORM).
 *
 * Conventions
 * - Primary keys are human-readable prefixed IDs (e.g. FRM-0001) issued by `nextId()`.
 * - Timestamps / dates are ISO-8601 strings (portable to PostgreSQL `timestamptz` / `date`).
 * - Quantities of biomass are stored in kilograms; money in INR.
 * - `isDemo` marks seeded demonstration records. `isSimulated` marks simulated sensor / AI data.
 *
 * The same table definitions can be ported to `drizzle-orm/pg-core` for PostgreSQL.
 */
import { sqliteTable, text, integer, real, index } from "drizzle-orm/sqlite-core";

const id = () => text("id").primaryKey();
const ts = (name: string) => text(name);
const demo = () => integer("is_demo", { mode: "boolean" }).notNull().default(true);
const json = <T>(name: string) => text(name, { mode: "json" }).$type<T>();

// ───────────────────────────── System ─────────────────────────────
export const users = sqliteTable("users", {
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull(),
  title: text("title"),
  status: text("status").notNull().default("active"),
  createdAt: ts("created_at").notNull(),
  lastLoginAt: ts("last_login_at"),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: json<unknown>("value").notNull(),
  updatedAt: ts("updated_at"),
});

export const sequences = sqliteTable("sequences", {
  prefix: text("prefix").primaryKey(),
  value: integer("value").notNull().default(0),
});

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: id(),
    actor: text("actor").notNull(),
    actorType: text("actor_type").notNull(), // admin | agent | system
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    before: json<Record<string, unknown> | null>("before"),
    after: json<Record<string, unknown> | null>("after"),
    note: text("note"),
    at: ts("at").notNull(),
  },
  (t) => [index("audit_at_idx").on(t.at)],
);

export const events = sqliteTable(
  "events",
  {
    id: id(),
    type: text("type").notNull(),
    title: text("title").notNull(),
    detail: text("detail"),
    link: text("link"),
    at: ts("at").notNull(),
  },
  (t) => [index("events_at_idx").on(t.at)],
);

export const notifications = sqliteTable("notifications", {
  id: id(),
  type: text("type").notNull(),
  title: text("title").notNull(),
  body: text("body"),
  link: text("link"),
  severity: text("severity").notNull().default("info"),
  read: integer("read", { mode: "boolean" }).notNull().default(false),
  createdAt: ts("created_at").notNull(),
});

// ──────────────────────── Configuration data ───────────────────────
export const materialTypes = sqliteTable("material_types", {
  id: id(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  unit: text("unit").notNull().default("kg"),
  description: text("description"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
});

export const qualityParameters = sqliteTable("quality_parameters", {
  id: id(),
  materialTypeId: text("material_type_id").notNull().references(() => materialTypes.id),
  name: text("name").notNull(),
  unit: text("unit"),
  minValue: real("min_value"),
  maxValue: real("max_value"),
  required: integer("required", { mode: "boolean" }).notNull().default(false),
});

// ─────────────────────────── Farmers & land ─────────────────────────
export const farmers = sqliteTable(
  "farmers",
  {
    id: id(),
    fullName: text("full_name").notNull(),
    phone: text("phone").notNull(),
    email: text("email"),
    address: text("address"),
    state: text("state").notNull(),
    district: text("district").notNull(),
    taluk: text("taluk").notNull(),
    village: text("village").notNull(),
    lat: real("lat"),
    lng: real("lng"),
    registeredAt: ts("registered_at").notNull(),
    accountStatus: text("account_status").notNull().default("active"), // active | inactive | pending | suspended
    registrationSource: text("registration_source").notNull(), // mobile_app | ai_call | field_team | admin
    verificationStatus: text("verification_status").notNull().default("unverified"), // unverified | pending | verified
    notes: text("notes"),
    isDemo: demo(),
    updatedAt: ts("updated_at"),
  },
  (t) => [index("farmers_phone_idx").on(t.phone)],
);

export const farms = sqliteTable("farms", {
  id: id(),
  farmerId: text("farmer_id").notNull().references(() => farmers.id),
  name: text("name").notNull(),
  village: text("village").notNull(),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  totalAreaAcres: real("total_area_acres").notNull(),
  cultivatedAreaAcres: real("cultivated_area_acres").notNull(),
  status: text("status").notNull().default("active"),
  isDemo: demo(),
});

/** Simulated government land registry. Never real data. */
export const registryRecords = sqliteTable("registry_records", {
  id: id(),
  recordRef: text("record_ref").notNull(),
  state: text("state").notNull(),
  district: text("district").notNull(),
  taluk: text("taluk").notNull(),
  village: text("village").notNull(),
  surveyNumber: text("survey_number").notNull(),
  subdivision: text("subdivision"),
  recordedAreaAcres: real("recorded_area_acres").notNull(),
  holderName: text("holder_name").notNull(),
  landUse: text("land_use"),
  boundary: json<[number, number][]>("boundary").notNull(),
  centroidLat: real("centroid_lat").notNull(),
  centroidLng: real("centroid_lng").notNull(),
});

export const landParcels = sqliteTable("land_parcels", {
  id: id(),
  farmerId: text("farmer_id").notNull().references(() => farmers.id),
  farmId: text("farm_id").references(() => farms.id),
  registryRecordId: text("registry_record_id").references(() => registryRecords.id),
  surveyNumber: text("survey_number").notNull(),
  subdivision: text("subdivision"),
  state: text("state").notNull(),
  district: text("district").notNull(),
  taluk: text("taluk").notNull(),
  village: text("village").notNull(),
  registeredAreaAcres: real("registered_area_acres"),
  registryAreaAcres: real("registry_area_acres"),
  declaredAreaAcres: real("declared_area_acres"),
  cultivatedAreaAcres: real("cultivated_area_acres"),
  landholderName: text("landholder_name"),
  boundary: json<[number, number][] | null>("boundary"),
  centroidLat: real("centroid_lat"),
  centroidLng: real("centroid_lng"),
  dataSource: text("data_source").notNull(), // farmer_declared | mock_registry | admin
  verificationStatus: text("verification_status").notNull(), // farmer_declared | mock_registry_match | pending_verification | admin_verified | match_not_found
  farmerConfirmed: integer("farmer_confirmed", { mode: "boolean" }).notNull().default(false),
  createdAt: ts("created_at").notNull(),
  isDemo: demo(),
});

export const cropRecords = sqliteTable("crop_records", {
  id: id(),
  farmerId: text("farmer_id").notNull().references(() => farmers.id),
  parcelId: text("parcel_id").references(() => landParcels.id),
  cropType: text("crop_type").notNull(),
  materialTypeId: text("material_type_id").references(() => materialTypes.id),
  cultivatedAreaAcres: real("cultivated_area_acres").notNull(),
  sowingDate: ts("sowing_date"),
  harvestStart: ts("harvest_start"),
  harvestEnd: ts("harvest_end"),
  estimatedBiomassKg: real("estimated_biomass_kg").notNull(),
  isDemo: demo(),
});

// ───────────────────────── Farmer interaction ──────────────────────
export type TranscriptLine = { speaker: "agent" | "caller" | "system"; text: string; t: number };
export const callRecords = sqliteTable("call_records", {
  id: id(),
  farmerId: text("farmer_id").references(() => farmers.id),
  phone: text("phone").notNull(),
  callerName: text("caller_name"),
  startedAt: ts("started_at").notNull(),
  durationSec: integer("duration_sec").notNull().default(0),
  status: text("status").notNull(), // completed | missed | needs_review | failed
  isNewUser: integer("is_new_user", { mode: "boolean" }).notNull().default(false),
  transcript: json<TranscriptLine[]>("transcript"),
  summary: text("summary"),
  extracted: json<Record<string, string | number | null>>("extracted"),
  accountResult: text("account_result"), // created | updated | none | review
  reviewStatus: text("review_status").notNull().default("not_required"), // pending | reviewed | not_required
  isSimulated: integer("is_simulated", { mode: "boolean" }).notNull().default(true),
});

export const agentActivities = sqliteTable(
  "agent_activities",
  {
    id: id(),
    taskId: text("task_id").notNull(),
    agentKey: text("agent_key").notNull(),
    task: text("task").notNull(),
    relatedType: text("related_type"),
    relatedId: text("related_id"),
    startedAt: ts("started_at").notNull(),
    completedAt: ts("completed_at"),
    result: text("result"),
    status: text("status").notNull(), // idle | working | completed | waiting_approval | needs_attention | failed
    requiresApproval: integer("requires_approval", { mode: "boolean" }).notNull().default(false),
    approvalId: text("approval_id"),
  },
  (t) => [index("agent_act_idx").on(t.agentKey, t.startedAt)],
);

// ───────────────────────── Procurement ─────────────────────────────
export const procurementOrders = sqliteTable("procurement_orders", {
  id: id(),
  materialTypeId: text("material_type_id").notNull().references(() => materialTypes.id),
  requiredQtyKg: real("required_qty_kg").notNull(),
  orderDate: ts("order_date").notNull(),
  requiredDate: ts("required_date").notNull(),
  status: text("status").notNull(), // draft | proposed | awaiting_approval | sent_to_farmer | accepted | scheduled | collected | quality_checked | completed | cancelled
  targetRate: real("target_rate").notNull(),
  priority: text("priority").notNull().default("normal"), // low | normal | high | urgent
  notes: text("notes"),
  createdBy: text("created_by").notNull(),
  source: text("source").notNull().default("manual"), // manual | agent
  isDemo: demo(),
});

export const orderAllocations = sqliteTable("order_allocations", {
  id: id(),
  orderId: text("order_id").notNull().references(() => procurementOrders.id),
  farmerId: text("farmer_id").notNull().references(() => farmers.id),
  farmId: text("farm_id").references(() => farms.id),
  allocatedQtyKg: real("allocated_qty_kg").notNull(),
  acceptedQtyKg: real("accepted_qty_kg").notNull().default(0),
  deliveredQtyKg: real("delivered_qty_kg").notNull().default(0),
  agreedRate: real("agreed_rate").notNull(),
  estCollectionDate: ts("est_collection_date"),
  status: text("status").notNull(), // proposed | sent | accepted | declined | scheduled | collected | cancelled
  isDemo: demo(),
});

export const orderEvents = sqliteTable("order_events", {
  id: id(),
  orderId: text("order_id").notNull().references(() => procurementOrders.id),
  status: text("status").notNull(),
  note: text("note"),
  actor: text("actor").notNull(),
  at: ts("at").notNull(),
});

export type QualityAdjustment = { parameter: string; condition: string; adjustmentPerKg: number };
export const supplierContracts = sqliteTable("supplier_contracts", {
  id: id(),
  farmerId: text("farmer_id").notNull().references(() => farmers.id),
  materialTypeId: text("material_type_id").notNull().references(() => materialTypes.id),
  baseRate: real("base_rate").notNull(),
  effectiveDate: ts("effective_date").notNull(),
  expiryDate: ts("expiry_date").notNull(),
  minQtyKg: real("min_qty_kg"),
  maxQtyKg: real("max_qty_kg"),
  qualityAdjustments: json<QualityAdjustment[]>("quality_adjustments"),
  terms: text("terms"),
  status: text("status").notNull(), // draft | active | expired | terminated
  isDemo: demo(),
});

export const priceRates = sqliteTable("price_rates", {
  id: id(),
  materialTypeId: text("material_type_id").notNull().references(() => materialTypes.id),
  region: text("region").notNull().default("All regions"),
  baseRate: real("base_rate").notNull(),
  qualityAdj: real("quality_adj").notNull().default(0),
  transportAdj: real("transport_adj").notNull().default(0),
  approvedRate: real("approved_rate").notNull(),
  effectiveDate: ts("effective_date").notNull(),
  expiryDate: ts("expiry_date"),
  status: text("status").notNull(), // active | superseded | proposed
  approvedBy: text("approved_by"),
});

export const priceHistory = sqliteTable("price_history", {
  id: id(),
  entityType: text("entity_type").notNull(), // contract | rate
  entityId: text("entity_id").notNull(),
  field: text("field").notNull(),
  oldValue: real("old_value"),
  newValue: real("new_value"),
  reason: text("reason"),
  approvedBy: text("approved_by").notNull(),
  changedAt: ts("changed_at").notNull(),
});

// ───────────────────────── Workforce & field ───────────────────────
export const operators = sqliteTable("operators", {
  id: id(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  roles: json<("field" | "machine")[]>("roles").notNull(),
  status: text("status").notNull().default("active"), // active | on_leave | inactive
  location: text("location").notNull(),
  skills: json<string[]>("skills"),
  joinedAt: ts("joined_at").notNull(),
  isDemo: demo(),
});

export const vehicles = sqliteTable("vehicles", {
  id: id(),
  regNumber: text("reg_number").notNull(),
  type: text("type").notNull(),
  capacityKg: real("capacity_kg").notNull(),
  status: text("status").notNull().default("available"), // available | in_use | maintenance
  homeOperatorId: text("home_operator_id").references(() => operators.id),
  isDemo: demo(),
});

export const collectionAssignments = sqliteTable("collection_assignments", {
  id: id(),
  orderId: text("order_id").notNull().references(() => procurementOrders.id),
  allocationId: text("allocation_id").references(() => orderAllocations.id),
  farmerId: text("farmer_id").notNull().references(() => farmers.id),
  farmId: text("farm_id").references(() => farms.id),
  operatorId: text("operator_id").references(() => operators.id),
  vehicleId: text("vehicle_id").references(() => vehicles.id),
  scheduledDate: ts("scheduled_date").notNull(),
  scheduledTime: text("scheduled_time").notNull(),
  expectedQtyKg: real("expected_qty_kg").notNull(),
  destination: text("destination").notNull(),
  status: text("status").notNull(), // unassigned | scheduled | in_progress | completed | delayed | cancelled
  createdAt: ts("created_at").notNull(),
  isDemo: demo(),
});

export const collectionRecords = sqliteTable("collection_records", {
  id: id(),
  assignmentId: text("assignment_id").notNull().references(() => collectionAssignments.id),
  orderId: text("order_id").notNull().references(() => procurementOrders.id),
  farmerId: text("farmer_id").notNull().references(() => farmers.id),
  materialTypeId: text("material_type_id").notNull().references(() => materialTypes.id),
  arrivalAt: ts("arrival_at").notNull(),
  completedAt: ts("completed_at").notNull(),
  expectedQtyKg: real("expected_qty_kg").notNull(),
  grossKg: real("gross_kg").notNull(),
  tareKg: real("tare_kg").notNull(),
  netKg: real("net_kg").notNull(),
  acceptedKg: real("accepted_kg").notNull(),
  rejectedKg: real("rejected_kg").notNull(),
  moisturePct: real("moisture_pct"),
  qualityStatus: text("quality_status").notNull(), // accepted | partial | rejected
  farmerConfirmed: integer("farmer_confirmed", { mode: "boolean" }).notNull().default(false),
  agreedRate: real("agreed_rate").notNull(),
  notes: text("notes"),
  receiptNo: text("receipt_no").notNull(),
  isDemo: demo(),
});

export type InspectionResult = { parameter: string; value: number | null; unit?: string | null; pass: boolean | null };
export const qualityInspections = sqliteTable("quality_inspections", {
  id: id(),
  collectionId: text("collection_id").references(() => collectionRecords.id),
  lotId: text("lot_id"),
  materialTypeId: text("material_type_id").notNull().references(() => materialTypes.id),
  results: json<InspectionResult[]>("results").notNull(),
  result: text("result").notNull(), // pass | conditional | fail
  inspector: text("inspector").notNull(),
  notes: text("notes"),
  inspectedAt: ts("inspected_at").notNull(),
});

// ───────────────────────── Inventory ───────────────────────────────
export const inventoryLots = sqliteTable("inventory_lots", {
  id: id(),
  materialTypeId: text("material_type_id").notNull().references(() => materialTypes.id),
  collectionId: text("collection_id").references(() => collectionRecords.id),
  farmerId: text("farmer_id").references(() => farmers.id),
  orderId: text("order_id").references(() => procurementOrders.id),
  receivedKg: real("received_kg").notNull(),
  availableKg: real("available_kg").notNull(),
  reservedKg: real("reserved_kg").notNull().default(0),
  consumedKg: real("consumed_kg").notNull().default(0),
  adjustedKg: real("adjusted_kg").notNull().default(0),
  unitCost: real("unit_cost").notNull(),
  receivedAt: ts("received_at").notNull(),
  status: text("status").notNull(), // available | reserved | depleted | quarantined
  isDemo: demo(),
});

export const stockMovements = sqliteTable(
  "stock_movements",
  {
    id: id(),
    lotType: text("lot_type").notNull(), // raw | product
    lotId: text("lot_id").notNull(),
    type: text("type").notNull(), // receipt | reserve | release | consume | adjust | production | sale
    qty: real("qty").notNull(),
    refType: text("ref_type"),
    refId: text("ref_id"),
    reason: text("reason"),
    actor: text("actor").notNull(),
    at: ts("at").notNull(),
  },
  (t) => [index("stock_lot_idx").on(t.lotId)],
);

// ───────────────────────── Machines & production ───────────────────
export const machines = sqliteTable("machines", {
  id: id(),
  name: text("name").notNull(),
  location: text("location").notNull(),
  type: text("type").notNull(),
  installedAt: ts("installed_at").notNull(),
  status: text("status").notNull(), // running | idle | offline | maintenance | down
  operatingHours: real("operating_hours").notNull(),
  serviceIntervalHours: real("service_interval_hours").notNull(),
  lastServiceHours: real("last_service_hours").notNull(),
  lastServiceDate: ts("last_service_date"),
  acquisitionCost: real("acquisition_cost").notNull(),
  installationCost: real("installation_cost").notNull(),
  salvageValue: real("salvage_value").notNull().default(0),
  usefulLifeHours: real("useful_life_hours").notNull(),
  depreciationMethod: text("depreciation_method").notNull().default("straight_line_hours"),
  notes: text("notes"),
  isDemo: demo(),
});

export const sensors = sqliteTable("sensors", {
  id: id(),
  machineId: text("machine_id").notNull().references(() => machines.id),
  type: text("type").notNull(),
  label: text("label").notNull(),
  unit: text("unit").notNull(),
  warnMin: real("warn_min"),
  warnMax: real("warn_max"),
  connection: text("connection").notNull().default("simulated"), // simulated | not_connected | connected
});

export const sensorReadings = sqliteTable(
  "sensor_readings",
  {
    id: id(),
    sensorId: text("sensor_id").notNull().references(() => sensors.id),
    machineId: text("machine_id").notNull().references(() => machines.id),
    value: real("value").notNull(),
    recordedAt: ts("recorded_at").notNull(),
    source: text("source").notNull().default("simulator"),
    isSimulated: integer("is_simulated", { mode: "boolean" }).notNull().default(true),
  },
  (t) => [index("sensor_read_idx").on(t.sensorId, t.recordedAt)],
);

export const machineShifts = sqliteTable("machine_shifts", {
  id: id(),
  operatorId: text("operator_id").notNull().references(() => operators.id),
  machineId: text("machine_id").notNull().references(() => machines.id),
  date: ts("date").notNull(),
  startTime: text("start_time").notNull(),
  endTime: text("end_time").notNull(),
  status: text("status").notNull(), // scheduled | active | completed | missed
  issues: text("issues"),
  handoverNotes: text("handover_notes"),
  isDemo: demo(),
});

export const machineDowntime = sqliteTable("machine_downtime", {
  id: id(),
  machineId: text("machine_id").notNull().references(() => machines.id),
  startAt: ts("start_at").notNull(),
  endAt: ts("end_at"),
  reason: text("reason").notNull(),
  hours: real("hours"),
});

export const products = sqliteTable("products", {
  id: id(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  unit: text("unit").notNull(),
  description: text("description"),
  productionMethod: text("production_method"),
  machineType: text("machine_type"),
  expectedYieldPct: real("expected_yield_pct"),
  targetPrice: real("target_price").notNull(),
  status: text("status").notNull().default("active"),
  isDemo: demo(),
});

export const productionBatches = sqliteTable("production_batches", {
  id: id(),
  machineId: text("machine_id").notNull().references(() => machines.id),
  operatorId: text("operator_id").notNull().references(() => operators.id),
  shiftId: text("shift_id").references(() => machineShifts.id),
  productId: text("product_id").notNull().references(() => products.id),
  inputQtyKg: real("input_qty_kg").notNull(),
  startAt: ts("start_at").notNull(),
  endAt: ts("end_at"),
  outputQty: real("output_qty"),
  status: text("status").notNull(), // planned | in_progress | completed | cancelled
  transportCost: real("transport_cost"),
  labourCost: real("labour_cost"),
  electricityKwh: real("electricity_kwh"),
  electricityCost: real("electricity_cost"),
  consumablesCost: real("consumables_cost"),
  otherCost: real("other_cost"),
  notes: text("notes"),
  isDemo: demo(),
});

export const batchInputs = sqliteTable("batch_inputs", {
  id: id(),
  batchId: text("batch_id").notNull().references(() => productionBatches.id),
  lotId: text("lot_id").notNull().references(() => inventoryLots.id),
  qtyKg: real("qty_kg").notNull(),
  unitCost: real("unit_cost").notNull(),
});

export const productLots = sqliteTable("product_lots", {
  id: id(),
  productId: text("product_id").notNull().references(() => products.id),
  batchId: text("batch_id").notNull().references(() => productionBatches.id),
  manufacturedQty: real("manufactured_qty").notNull(),
  availableQty: real("available_qty").notNull(),
  unitCost: real("unit_cost").notNull(),
  costComplete: integer("cost_complete", { mode: "boolean" }).notNull().default(true),
  manufacturedAt: ts("manufactured_at").notNull(),
  isDemo: demo(),
});

// ───────────────────────── Sales ───────────────────────────────────
export const buyers = sqliteTable("buyers", {
  id: id(),
  name: text("name").notNull(),
  organization: text("organization").notNull(),
  contactName: text("contact_name"),
  phone: text("phone"),
  email: text("email"),
  address: text("address"),
  status: text("status").notNull().default("active"),
  isDemo: demo(),
});

export const salesOrders = sqliteTable("sales_orders", {
  id: id(),
  buyerId: text("buyer_id").notNull().references(() => buyers.id),
  orderDate: ts("order_date").notNull(),
  expectedDelivery: ts("expected_delivery"),
  status: text("status").notNull(), // draft | confirmed | dispatched | delivered | cancelled
  invoiceRef: text("invoice_ref"),
  invoiceStatus: text("invoice_status").notNull().default("not_invoiced"), // not_invoiced | invoiced
  paymentStatus: text("payment_status").notNull().default("unpaid"), // unpaid | partial | paid
  notes: text("notes"),
  isDemo: demo(),
});

export const salesOrderItems = sqliteTable("sales_order_items", {
  id: id(),
  salesOrderId: text("sales_order_id").notNull().references(() => salesOrders.id),
  productId: text("product_id").notNull().references(() => products.id),
  productLotId: text("product_lot_id").notNull().references(() => productLots.id),
  qty: real("qty").notNull(),
  unitPrice: real("unit_price").notNull(),
  lineTotal: real("line_total").notNull(),
  unitCost: real("unit_cost").notNull(),
});

// ───────────────────────── Finance ─────────────────────────────────
export const farmerLedger = sqliteTable(
  "farmer_ledger",
  {
    id: id(),
    farmerId: text("farmer_id").notNull().references(() => farmers.id),
    type: text("type").notNull(), // supply_credit | adjustment | payment
    collectionId: text("collection_id"),
    orderId: text("order_id"),
    amount: real("amount").notNull(), // always positive; meaning derived from type
    direction: text("direction").notNull().default("credit"), // credit (owed to farmer) | debit (reduces payable)
    date: ts("date").notNull(),
    status: text("status").notNull(), // approved | pending_approval | rejected
    reference: text("reference").notNull(),
    note: text("note"),
  },
  (t) => [index("ledger_farmer_idx").on(t.farmerId)],
);

export const payments = sqliteTable("payments", {
  id: id(),
  partyType: text("party_type").notNull(), // farmer | buyer
  partyId: text("party_id").notNull(),
  salesOrderId: text("sales_order_id"),
  amount: real("amount").notNull(),
  date: ts("date").notNull(),
  status: text("status").notNull(), // completed | pending | failed
  method: text("method").notNull().default("bank_transfer"),
  reference: text("reference").notNull(),
  reconciled: integer("reconciled", { mode: "boolean" }).notNull().default(true),
});

export const expenses = sqliteTable("expenses", {
  id: id(),
  category: text("category").notNull(), // transport | electricity | labour | maintenance | consumables | other | procurement
  relatedType: text("related_type"),
  relatedId: text("related_id"),
  amount: real("amount").notNull(),
  date: ts("date").notNull(),
  description: text("description").notNull(),
  isEstimate: integer("is_estimate", { mode: "boolean" }).notNull().default(false),
});

// ───────────────────────── Maintenance ─────────────────────────────
export const maintenanceRecords = sqliteTable("maintenance_records", {
  id: id(),
  machineId: text("machine_id").notNull().references(() => machines.id),
  task: text("task").notNull(),
  type: text("type").notNull(), // scheduled | repair | inspection
  scheduledDate: ts("scheduled_date"),
  dueHours: real("due_hours"),
  completedAt: ts("completed_at"),
  responsible: text("responsible"),
  cost: real("cost"),
  status: text("status").notNull(), // draft | scheduled | in_progress | completed | cancelled
  notes: text("notes"),
  source: text("source").notNull().default("manual"), // manual | rule | agent
});

export const spareParts = sqliteTable("spare_parts", {
  id: id(),
  name: text("name").notNull(),
  machineCompat: text("machine_compat").notNull(),
  qty: real("qty").notNull(),
  reorderLevel: real("reorder_level").notNull(),
  unitCost: real("unit_cost").notNull(),
  lastReplacedAt: ts("last_replaced_at"),
});

// ───────────────────────── Exceptions & approvals ──────────────────
export const exceptions = sqliteTable("exceptions", {
  id: id(),
  title: text("title").notNull(),
  category: text("category").notNull(), // farmer_land | procurement | collection | inventory | machinery | finance | ai
  severity: text("severity").notNull(), // low | medium | high | critical
  relatedType: text("related_type"),
  relatedId: text("related_id"),
  description: text("description").notNull(),
  evidence: json<Record<string, string | number | null>>("evidence"),
  assignedTo: text("assigned_to"),
  createdAt: ts("created_at").notNull(),
  dueDate: ts("due_date"),
  status: text("status").notNull(), // draft | open | acknowledged | in_progress | waiting | resolved | closed
  resolutionNotes: text("resolution_notes"),
  source: text("source").notNull().default("system"), // system | agent | admin
  ruleKey: text("rule_key"),
});

export const exceptionComments = sqliteTable("exception_comments", {
  id: id(),
  exceptionId: text("exception_id").notNull().references(() => exceptions.id),
  author: text("author").notNull(),
  body: text("body").notNull(),
  kind: text("kind").notNull().default("comment"), // comment | status | assignment
  at: ts("at").notNull(),
});

export const approvals = sqliteTable("approvals", {
  id: id(),
  actionType: text("action_type").notNull(),
  title: text("title").notNull(),
  relatedType: text("related_type"),
  relatedId: text("related_id"),
  requestedBy: text("requested_by").notNull(),
  requestedByType: text("requested_by_type").notNull(), // user | agent
  agentKey: text("agent_key"),
  payload: json<Record<string, unknown>>("payload").notNull(),
  supporting: json<{ label: string; value: string }[]>("supporting"),
  status: text("status").notNull(), // pending | approved | rejected | changes_requested
  decidedBy: text("decided_by"),
  decidedAt: ts("decided_at"),
  notes: text("notes"),
  resultRef: text("result_ref"),
  createdAt: ts("created_at").notNull(),
});
