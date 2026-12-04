import "server-only";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { getSetting } from "@/server/core";
import { suggestPrice, sum } from "@/lib/calc";
import { addDays, todayISO } from "@/lib/utils";

const RULES = { supplyElasticity: 0.12, moistureBaseline: 18, moisturePenaltyPerPct: 0.04, maxChangePct: 10, transportCostPerKgPerKm: 0.012 };

/**
 * Rule-based price suggestions per material (transparent; NOT machine learning).
 * Inputs: last-90-day purchase rates, harvest-window supply vs open demand, average moisture, transport cost.
 */
export function priceSuggestions() {
  const db = getDb();
  const today = todayISO();
  const rules = getSetting(db, "pricingRules", RULES) as typeof RULES;
  const materials = db.select().from(s.materialTypes).all();
  const rates = db.select().from(s.priceRates).all();
  const cols = db.select().from(s.collectionRecords).all().filter((c) => c.completedAt.slice(0, 10) >= addDays(today, -90));
  const crops = db.select().from(s.cropRecords).all();
  const orders = db.select().from(s.procurementOrders).all().filter((o) => !["completed", "cancelled"].includes(o.status));
  const allCols = db.select().from(s.collectionRecords).all();
  return materials.map((m) => {
    const current = rates.find((r) => r.materialTypeId === m.id && r.status === "active");
    const mc = cols.filter((c) => c.materialTypeId === m.id);
    const supply = sum(crops.filter((c) => c.materialTypeId === m.id && (c.harvestEnd ?? "") >= today && (c.harvestStart ?? "9999") <= addDays(today, 30)), (c) => c.estimatedBiomassKg) * 0.3 - sum(db.select().from(s.orderAllocations).all().filter((a) => ["sent", "accepted", "scheduled"].includes(a.status) && orders.some((o) => o.id === a.orderId && o.materialTypeId === m.id)), (a) => a.allocatedQtyKg - a.deliveredQtyKg);
    const demand = sum(orders.filter((o) => o.materialTypeId === m.id), (o) => o.requiredQtyKg - sum(allCols.filter((c) => c.orderId === o.id), (c) => c.acceptedKg));
    const moist = mc.filter((c) => c.moisturePct != null);
    const avgMoisture = moist.length ? sum(moist, (c) => c.moisturePct!) / moist.length : null;
    const currentRate = current?.approvedRate ?? (mc[0]?.agreedRate ?? 2.5);
    const res = suggestPrice({
      historicalRates: mc.map((c) => c.agreedRate), availableSupplyKg: Math.max(0, Math.round(supply)), demandKg: Math.max(0, Math.round(demand)), avgMoisturePct: avgMoisture,
      transportCostPerKg: Math.round(rules.transportCostPerKgPerKm * 4 * 100) / 100, currentRate, rules,
    });
    return {
      materialTypeId: m.id, material: m.name, currentRate, currentRateId: current?.id ?? null, samples: mc.length, supplyKg: Math.max(0, Math.round(supply)), demandKg: Math.max(0, Math.round(demand)),
      avgMoisture: avgMoisture == null ? null : Math.round(avgMoisture * 10) / 10, ...res,
      significant: Math.abs(res.changePct) >= 1,
    };
  });
}
export type PriceSuggestion = ReturnType<typeof priceSuggestions>[number];
