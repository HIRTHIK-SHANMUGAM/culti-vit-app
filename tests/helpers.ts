import { openDatabase } from "@/db/client";
import { seedDatabase } from "@/db/seed";
import type { Ctx, DB } from "@/server/core";

/** A fresh, fully seeded in-memory database (deterministic seed). */
export function freshDb(): DB {
  const { db } = openDatabase(":memory:");
  seedDatabase(db, { today: new Date(Date.UTC(2026, 11, 4)), seed: 7 });
  return db;
}
export const NOW = "2026-12-04T10:00:00.000Z";
export const TODAY = "2026-12-04";
export const adminCtx = (db: DB): Ctx => ({ db, actor: "Test Admin", actorType: "admin", now: NOW });
export const staffCtx = (db: DB): Ctx => ({ db, actor: "Test Staff", actorType: "admin", now: NOW });
export const agentCtxFor = (db: DB, name = "Test Agent (simulated)"): Ctx => ({ db, actor: name, actorType: "agent", now: NOW });
