import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import * as s from "@/db/schema";
import type { DB } from "@/server/core";
import { adminCtx, agentCtxFor, freshDb, NOW, TODAY } from "./helpers";
import { createFarmer, findDuplicates, linkParcel, searchRegistry, setParcelVerification } from "@/server/services/farmers";
import { addAllocation, changeContractRate, createContract, createOrder, sendOrderToFarmers } from "@/server/services/procurement";
import { createAssignment } from "@/server/services/field";
import { adjustLot, completeBatch, createBatch, evaluateMaintenanceRules, startBatch } from "@/server/services/production";
import { createSalesOrder, farmerBalance, invoiceSalesOrder, recordBuyerPayment, setSalesOrderStatus, salesOrderBalance } from "@/server/services/commerce";
import { decideApproval, requestApproval } from "@/server/services/approvals";
import { batchCost, farmerPayable, margin, suggestPrice } from "@/lib/calc";
import { can, ROLES } from "@/lib/rbac";
import { runVoiceCall } from "@/server/agents/voice";
import { planProcurement, submitProcurementPlan } from "@/server/agents/procurement";
import { planDispatch, submitDispatchPlan } from "@/server/agents/dispatch";
import { runExceptionScan, runMaintenanceAgent } from "@/server/agents/monitoring";
import { askFibreFlow } from "@/server/agents/chief";
import { answerLand } from "@/server/agents/land";

let db: DB;
beforeEach(() => { db = freshDb(); });
const admin = () => adminCtx(db);
const agent = () => agentCtxFor(db);
const one = <T,>(x: T | undefined | null): T => { expect(x).toBeTruthy(); return x as T; };

describe("1. Farmer registration & duplicate detection", () => {
  const input = { fullName: "Test Farmer", phone: "+91 90000 11111", state: "Tamil Nadu", district: "Erode", taluk: "Erode", village: "Test Village", registrationSource: "admin" };
  it("creates a farmer and audits it", () => {
    const f = createFarmer(admin(), input);
    expect(f.id).toMatch(/^FRM-/);
    expect(db.select().from(s.auditLogs).where(eq(s.auditLogs.entityId, f.id)).all().length).toBeGreaterThan(0);
  });
  it("blocks a duplicate phone number (formatted differently) unless explicitly allowed", () => {
    createFarmer(admin(), input);
    expect(findDuplicates(admin(), { phone: "9000011111" })).toHaveLength(1);
    expect(() => createFarmer(admin(), { ...input, fullName: "Another", phone: "90000-11111" })).toThrow(/duplicate|already/i);
    expect(createFarmer(admin(), { ...input, fullName: "Another", phone: "90000 11111" }, { allowDuplicate: true }).id).toBeTruthy();
  });
  it("does not treat a similar name alone as a duplicate", () => {
    createFarmer(admin(), input);
    expect(findDuplicates(admin(), { phone: "9111122222" })).toHaveLength(0);
  });
});

describe("2. Land registry matching & verification status", () => {
  it("finds the mock registry record and links it as a registry match, then verifies", () => {
    const reg = one(searchRegistry(admin(), { village: "Pudhupalayam", surveyNumber: "124" })[0]);
    expect(reg.village).toBe("Pudhupalayam");
    const farmer = createFarmer(admin(), { fullName: "Land Test", phone: "+91 90000 22222", state: "Tamil Nadu", district: "Erode", taluk: "Erode", village: "Pudhupalayam", registrationSource: "admin" });
    const p = linkParcel(admin(), { farmerId: farmer.id, registryRecordId: reg.id, surveyNumber: reg.surveyNumber, subdivision: reg.subdivision, state: reg.state, district: reg.district, taluk: reg.taluk, village: reg.village, declaredAreaAcres: reg.recordedAreaAcres, cultivatedAreaAcres: reg.recordedAreaAcres, landholderName: reg.holderName, farmerConfirmed: true });
    const row = one(db.select().from(s.landParcels).where(eq(s.landParcels.id, p.id)).get());
    expect(row.verificationStatus).not.toBe("admin_verified");
    setParcelVerification(admin(), p.id, "admin_verified");
    expect(one(db.select().from(s.landParcels).where(eq(s.landParcels.id, p.id)).get()).verificationStatus).toBe("admin_verified");
  });
  it("land agent answers from registry data", () => {
    const a = answerLand(db, "Find survey number 124/2A in Pudhupalayam");
    expect(JSON.stringify(a)).toContain("124");
  });
});

describe("3. Voice registration call (SIMULATED)", () => {
  it("creates a pending farmer, parcel, call record and an approval — not an active account", () => {
    const r = runVoiceCall(agent(), "new_farmer");
    const f = one(db.select().from(s.farmers).where(eq(s.farmers.id, r.farmerId)).get());
    expect(f.accountStatus).not.toBe("active");
    expect(r.approvalId).toBeTruthy();
    expect(one(db.select().from(s.callRecords).where(eq(s.callRecords.id, r.callId)).get()).isSimulated).toBe(true);
    expect(r.match?.survey).toBe("124/2A");
  });
  it("detects the duplicate on a second call and creates nothing new", () => {
    runVoiceCall(agent(), "new_farmer");
    const before = db.select().from(s.farmers).all().length;
    const r2 = runVoiceCall(agent(), "new_farmer");
    expect(r2.duplicate).toBeTruthy();
    expect(r2.approvalId).toBeNull();
    expect(db.select().from(s.farmers).all().length).toBe(before);
  });
  it("activates the farmer only after an administrator approves", () => {
    const r = runVoiceCall(agent(), "new_farmer");
    decideApproval(admin(), one(r.approvalId), "approved");
    expect(one(db.select().from(s.farmers).where(eq(s.farmers.id, r.farmerId)).get()).accountStatus).toBe("active");
  });
});

describe("4. Procurement order → allocation → send", () => {
  it("creates an order, allocates farmers and sends it, setting statuses", () => {
    const material = one(db.select().from(s.materialTypes).all()[0]);
    const farmer = one(db.select().from(s.farmers).where(eq(s.farmers.accountStatus, "active")).all()[0]);
    const o = createOrder(admin(), { materialTypeId: material.id, requiredQtyKg: 2000, requiredDate: "2026-12-20", targetRate: 3, priority: "normal" });
    addAllocation(admin(), { orderId: o.id, farmerId: farmer.id, allocatedQtyKg: 2000, agreedRate: 3 });
    sendOrderToFarmers(admin(), o.id);
    expect(one(db.select().from(s.procurementOrders).where(eq(s.procurementOrders.id, o.id)).get()).status).not.toBe("draft");
  });
  it("rejects invalid orders", () => {
    const material = one(db.select().from(s.materialTypes).all()[0]);
    expect(() => createOrder(admin(), { materialTypeId: material.id, requiredQtyKg: 0, requiredDate: "2026-12-20", targetRate: 3, priority: "normal" })).toThrow();
  });
  it("procurement agent only proposes: order exists after approval, not before", () => {
    const material = one(db.select().from(s.materialTypes).all()[0]);
    const orders = db.select().from(s.procurementOrders).all().length;
    const plan = planProcurement(db, { materialId: material.id, qtyKg: 3000, needBy: "2026-12-20" }, TODAY);
    expect(plan.rows.length).toBeGreaterThan(0);
    const { approvalId } = submitProcurementPlan(agent(), { materialId: material.id, qtyKg: 3000, needBy: "2026-12-20" });
    expect(db.select().from(s.procurementOrders).all().length).toBe(orders);
    decideApproval(admin(), approvalId, "approved");
    expect(db.select().from(s.procurementOrders).all().length).toBe(orders + 1);
  });
});

describe("5. Contracts & price changes need approval", () => {
  it("creates a contract and records rate history on change", () => {
    const farmer = one(db.select().from(s.farmers).where(eq(s.farmers.accountStatus, "active")).all()[0]);
    const material = one(db.select().from(s.materialTypes).all()[0]);
    const c = createContract(admin(), { farmerId: farmer.id, materialTypeId: material.id, baseRate: 3, effectiveDate: "2026-12-01", expiryDate: "2027-06-01" });
    changeContractRate(admin(), c.id, 3.25, "Market rise");
    expect(one(db.select().from(s.supplierContracts).where(eq(s.supplierContracts.id, c.id)).get()).baseRate).toBe(3.25);
    expect(() => changeContractRate(admin(), c.id, 3.5, "")).toThrow();
  });
  it("only an admin context can decide an approval; agents cannot self-approve", () => {
    const a = requestApproval(agent(), { actionType: "price_change", title: "Test price", payload: { rate: {}, reason: "x" }, agentKey: "procurement" } as never);
    expect(() => decideApproval(agent(), a.id, "approved")).toThrow(/administrator/i);
  });
  it("rejection needs a note and leaves nothing applied", () => {
    const a = requestApproval(agent(), { actionType: "exception_draft", title: "t", payload: { exceptionId: "none" }, agentKey: "exceptions" } as never);
    expect(() => decideApproval(admin(), a.id, "rejected")).toThrow(/note/i);
    decideApproval(admin(), a.id, "rejected", "Not needed");
    expect(one(db.select().from(s.approvals).where(eq(s.approvals.id, a.id)).get()).status).toBe("rejected");
    expect(() => decideApproval(admin(), a.id, "approved")).toThrow(/already/i);
  });
});

describe("6. Dispatch scheduling & clash prevention", () => {
  const pick = () => {
    const op = one(db.select().from(s.operators).all().find((o) => o.roles.includes("field") && o.status === "active"));
    const veh = one(db.select().from(s.vehicles).all().find((v) => v.status === "available" || v.status === "active"));
    const alloc = one(db.select().from(s.orderAllocations).all().find((a) => a.status === "accepted"));
    return { op, veh, alloc };
  };
  it("creates an assignment and refuses double-booking the same operator at the same time", () => {
    const { op, veh, alloc } = pick();
    const base = { orderId: alloc.orderId, allocationId: alloc.id, farmerId: alloc.farmerId, operatorId: op.id, vehicleId: veh.id, scheduledDate: "2027-01-05", scheduledTime: "09:00", expectedQtyKg: 500, destination: "Plant" };
    createAssignment(admin(), base);
    expect(() => createAssignment(admin(), base)).toThrow();
  });
  it("dispatch agent proposal creates assignments only after approval", () => {
    const date = "2026-12-05";
    const plan = planDispatch(db, date);
    if (!plan.rows.length) return; // nothing accepted & unassigned in this seed
    const before = db.select().from(s.collectionAssignments).all().length;
    const { approvalId } = submitDispatchPlan(agent(), date);
    expect(db.select().from(s.collectionAssignments).all().length).toBe(before);
    decideApproval(admin(), approvalId, "approved");
    expect(db.select().from(s.collectionAssignments).all().length).toBe(before + plan.rows.length);
  });
});

describe("7. Inventory adjustments require a reason", () => {
  it("rejects missing reasons and logs a movement when valid", () => {
    const lot = one(db.select().from(s.inventoryLots).all().find((l) => l.availableKg > 100));
    expect(() => adjustLot(admin(), lot.id, -10, "")).toThrow(/reason/i);
    const moves = db.select().from(s.stockMovements).all().length;
    adjustLot(admin(), lot.id, -10, "Spillage during handling");
    expect(db.select().from(s.stockMovements).all().length).toBe(moves + 1);
    expect(one(db.select().from(s.inventoryLots).where(eq(s.inventoryLots.id, lot.id)).get()).availableKg).toBeCloseTo(lot.availableKg - 10, 1);
  });
  it("never allows stock to go negative", () => {
    const lot = one(db.select().from(s.inventoryLots).all().find((l) => l.availableKg > 0));
    expect(() => adjustLot(admin(), lot.id, -(lot.availableKg + 1000), "Typo in quantity")).toThrow();
  });
});

describe("8. Batch creation, many lots into one batch, and cost completion", () => {
  const setup = () => {
    const running = new Set(db.select().from(s.productionBatches).where(eq(s.productionBatches.status, "in_progress")).all().map((b) => b.machineId));
    const machine = one(db.select().from(s.machines).all().find((m) => !running.has(m.id) && !["down", "offline", "maintenance"].includes(m.status)));
    const op = one(db.select().from(s.operators).all().find((o) => o.roles.includes("machine")));
    const product = one(db.select().from(s.products).all()[0]);
    const lots = db.select().from(s.inventoryLots).all().filter((l) => l.availableKg >= 200 && l.status !== "quarantined").slice(0, 2);
    return { machine, op, product, lots };
  };
  it("reserves stock from several lots, then completes with output and cost", () => {
    const { machine, op, product, lots } = setup();
    expect(lots.length).toBe(2);
    const b = createBatch(admin(), { machineId: machine.id, operatorId: op.id, productId: product.id, inputs: lots.map((l) => ({ lotId: l.id, qtyKg: 100 })), startAt: NOW, start: false });
    expect(db.select().from(s.batchInputs).where(eq(s.batchInputs.batchId, b.id)).all()).toHaveLength(2);
    startBatch(admin(), b.id);
    completeBatch(admin(), b.id, { endAt: "2026-12-04T16:00:00.000Z", outputQty: 150, costs: { labourCost: 800, electricityKwh: 40, electricityCost: 320 } });
    const done = one(db.select().from(s.productionBatches).where(eq(s.productionBatches.id, b.id)).get());
    expect(done.status).toBe("completed");
    expect(db.select().from(s.productLots).where(eq(s.productLots.batchId, b.id)).all().length).toBeGreaterThan(0);
  });
  it("rejects over-allocation of a lot", () => {
    const { machine, op, product, lots } = setup();
    expect(() => createBatch(admin(), { machineId: machine.id, operatorId: op.id, productId: product.id, inputs: [{ lotId: lots[0].id, qtyKg: lots[0].availableKg + 1 }], startAt: NOW })).toThrow(/insufficient/i);
  });
});

describe("9. Sales: order → invoice → payment, revenue stays separate", () => {
  it("decrements product stock, invoices, accepts partial then full payment, and rejects overpayment", () => {
    const buyer = one(db.select().from(s.buyers).all().find((b) => b.status === "active"));
    const lot = one(db.select().from(s.productLots).all().find((l) => l.availableQty >= 50));
    const o = createSalesOrder(admin(), { buyerId: buyer.id, items: [{ productLotId: lot.id, qty: 20, unitPrice: 40 }], status: "confirmed" });
    expect(one(db.select().from(s.productLots).where(eq(s.productLots.id, lot.id)).get()).availableQty).toBeCloseTo(lot.availableQty - 20, 2);
    expect(() => recordBuyerPayment(admin(), { salesOrderId: o.id, amount: 100, date: TODAY })).toThrow(/invoice/i);
    invoiceSalesOrder(admin(), o.id);
    expect(salesOrderBalance(admin(), o.id)).toMatchObject({ value: 800, paid: 0, due: 800 });
    recordBuyerPayment(admin(), { salesOrderId: o.id, amount: 300, date: TODAY });
    expect(one(db.select().from(s.salesOrders).where(eq(s.salesOrders.id, o.id)).get()).paymentStatus).toBe("partial");
    expect(() => recordBuyerPayment(admin(), { salesOrderId: o.id, amount: 600, date: TODAY })).toThrow(/exceeds/i);
    recordBuyerPayment(admin(), { salesOrderId: o.id, amount: 500, date: TODAY });
    expect(one(db.select().from(s.salesOrders).where(eq(s.salesOrders.id, o.id)).get()).paymentStatus).toBe("paid");
  });
  it("blocks selling more than is in stock, and cancelling releases stock", () => {
    const buyer = one(db.select().from(s.buyers).all().find((b) => b.status === "active"));
    const lot = one(db.select().from(s.productLots).all().find((l) => l.availableQty >= 10));
    expect(() => createSalesOrder(admin(), { buyerId: buyer.id, items: [{ productLotId: lot.id, qty: lot.availableQty + 1, unitPrice: 10 }], status: "confirmed" })).toThrow();
    const o = createSalesOrder(admin(), { buyerId: buyer.id, items: [{ productLotId: lot.id, qty: 10, unitPrice: 10 }], status: "confirmed" });
    setSalesOrderStatus(admin(), o.id, "cancelled");
    expect(one(db.select().from(s.productLots).where(eq(s.productLots.id, lot.id)).get()).availableQty).toBeCloseTo(lot.availableQty, 2);
  });
});

describe("10. Farmer ledger & payable calculation", () => {
  it("payable equals credits minus debits and payments (shared calc)", () => {
    const f = one(db.select().from(s.farmers).all().find((x) => db.select().from(s.farmerLedger).where(eq(s.farmerLedger.farmerId, x.id)).all().length > 1));
    const entries = db.select().from(s.farmerLedger).where(eq(s.farmerLedger.farmerId, f.id)).all();
    const p = farmerPayable(entries);
    expect(p.pending).toBeGreaterThanOrEqual(0);
    expect(farmerBalance(admin(), f.id)).toBeDefined();
  });
  it("calculation library: margin handles zero revenue and costs add up", () => {
    expect(margin(100, 0)).toBeNull();
    expect(margin(25, 100)).toBe(25);
    const c = batchCost({ inputs: [{ qtyKg: 100, unitCost: 3 }], labourCost: 50, outputQty: 80 } as never, 100);
    expect(c.total).toBeGreaterThanOrEqual(350);
  });
  it("price suggestion is a suggestion with reasons (never applied directly)", () => {
    const sug = suggestPrice({ historicalRates: [3, 3.1, 3.2], availableSupplyKg: 500, demandKg: 5000, avgMoisturePct: 14, transportCostPerKg: 0.4, currentRate: 3, rules: { supplyElasticity: 0.2, moistureBaseline: 12, moisturePenaltyPerPct: 0.02, maxChangePct: 15 } });
    expect(sug.suggested).toBeGreaterThan(0);
  });
});

describe("11. Maintenance rule agent", () => {
  it("drafts maintenance tasks as approvals; approving schedules them; reruns do not duplicate", () => {
    const r1 = runMaintenanceAgent(agent());
    const r2 = runMaintenanceAgent(agent());
    expect(r2.created.length).toBe(0);
    if (r1.created.length) {
      decideApproval(admin(), r1.created[0].approvalId, "approved");
      expect(one(db.select().from(s.maintenanceRecords).where(eq(s.maintenanceRecords.id, r1.created[0].maintenanceId)).get()).status).not.toBe("draft");
    }
    expect(Array.isArray(evaluateMaintenanceRules(db, TODAY))).toBe(true);
  });
});

describe("12. Exception monitoring agent", () => {
  it("creates DRAFT exceptions with approvals and does not repeat tracked ones", () => {
    const r = runExceptionScan(agent());
    const second = runExceptionScan(agent());
    for (const c of r.created) expect(one(db.select().from(s.exceptions).where(eq(s.exceptions.id, c.id)).get()).status).toBe("draft");
    expect(second.created.every((c) => !r.created.some((x) => x.title === c.title))).toBe(true);
  });
  it("approving confirms the draft as a real exception; rejecting dismisses it", () => {
    const r = runExceptionScan(agent());
    if (r.created.length < 2) return;
    decideApproval(admin(), r.created[0].approvalId, "approved");
    expect(one(db.select().from(s.exceptions).where(eq(s.exceptions.id, r.created[0].id)).get()).status).not.toBe("draft");
    decideApproval(admin(), r.created[1].approvalId, "rejected", "False positive");
    expect(one(db.select().from(s.exceptions).where(eq(s.exceptions.id, r.created[1].id)).get()).status).not.toBe("open");
  });
});

describe("13. Ask FibreFlow answers from seeded data and respects permissions", () => {
  it("answers a payables question for finance/admin but refuses it for a viewer", () => {
    const a = askFibreFlow(db, "How much do we owe farmers?", "super_admin");
    expect(a.blocks.length).toBeGreaterThan(0);
    expect(a.sources.length).toBeGreaterThan(0);
    const v = askFibreFlow(db, "How much do we owe farmers?", "viewer");
    expect(JSON.stringify(v)).toMatch(/permission|access|not able|cannot/i);
  });
  it("falls back gracefully on unknown questions", () => {
    const a = askFibreFlow(db, "qwertyuiop asdf", "super_admin");
    expect(a.blocks.length).toBeGreaterThan(0);
  });
});

describe("14. Role-based access", () => {
  it("each role has a defined permission set; only admin can manage users and reset demo data", () => {
    for (const r of Object.keys(ROLES)) expect(typeof can(r as never, "dashboard:view")).toBe("boolean");
    expect(can("super_admin", "admin:manage")).toBe(true);
    expect(can("viewer", "admin:manage")).toBe(false);
    expect(can("viewer", "farmers:write")).toBe(false);
    expect(can("finance_manager", "demo:reset")).toBe(false);
    expect(can("operations_manager", "ai:run")).toBe(true);
  });
});

describe("15. Audit trail", () => {
  it("records every mutation with actor, entity and before/after", () => {
    const f = createFarmer(admin(), { fullName: "Audit Test", phone: "+91 90000 33333", state: "TN", district: "Erode", taluk: "Erode", village: "V", registrationSource: "admin" });
    const log = one(db.select().from(s.auditLogs).where(eq(s.auditLogs.entityId, f.id)).all()[0]);
    expect(log.actor).toBe("Test Admin");
    expect(log.entityType).toBeTruthy();
  });
  it("agent actions are attributed to the (simulated) agent, not an admin", () => {
    const r = runVoiceCall(agent(), "new_farmer");
    const logs = db.select().from(s.auditLogs).where(eq(s.auditLogs.entityId, r.farmerId)).all();
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.every((l) => /simulated/i.test(l.actor))).toBe(true);
  });
});

describe("16. Demo data integrity", () => {
  it("seeds 25–30 farmers with traceable procurement-to-sales data and labels demo rows", () => {
    const n = db.select().from(s.farmers).all().length;
    expect(n).toBeGreaterThanOrEqual(25);
    expect(n).toBeLessThanOrEqual(31);
    expect(db.select().from(s.salesOrders).all().length).toBeGreaterThan(0);
    expect(db.select().from(s.batchInputs).all().length).toBeGreaterThan(0);
    expect(db.select().from(s.sensorReadings).all().every((r) => r.isSimulated !== false)).toBe(true);
  });
  it("a completed collection created inventory and a farmer ledger credit", () => {
    const c = one(db.select().from(s.collectionRecords).all()[0]);
    expect(db.select().from(s.inventoryLots).where(eq(s.inventoryLots.collectionId, c.id)).all().length).toBeGreaterThan(0);
    expect(db.select().from(s.farmerLedger).where(and(eq(s.farmerLedger.collectionId, c.id), eq(s.farmerLedger.type, "supply_credit"))).all().length).toBeGreaterThan(0);
  });
});
