/**
 * Core helpers shared by every domain service: execution context, ID sequences,
 * audit logging, activity events and notifications.
 */
import { eq, sql } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as s from "@/db/schema";

export type DB = BetterSQLite3Database<typeof s>;
export type Tx = DB | Parameters<Parameters<DB["transaction"]>[0]>[0];

export type ActorType = "admin" | "agent" | "system";
export interface Ctx {
  db: Tx;
  actor: string; // display name / id of the user or agent
  actorType: ActorType;
  now: string; // ISO timestamp the operation is recorded at
}

export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainError";
  }
}

export function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new DomainError(message);
}

export const PREFIX = {
  user: "USR", farmer: "FRM", farm: "FMS", parcel: "PCL", registry: "REG", crop: "CRP", call: "CALL",
  activity: "ACT", task: "TSK", order: "PO", allocation: "ALC", orderEvent: "OEV", contract: "CON",
  rate: "RATE", priceHistory: "PH", operator: "OPR", vehicle: "VEH", assignment: "ASN", collection: "COL",
  inspection: "QI", lot: "LOT", movement: "MOV", machine: "MCH", sensor: "SNS", reading: "RD",
  shift: "SFT", downtime: "DT", product: "PRD", batch: "BAT", batchInput: "BIN", productLot: "PLT",
  buyer: "BYR", salesOrder: "SO", salesItem: "SOI", ledger: "LED", payment: "PAY", expense: "EXP",
  maintenance: "MNT", part: "SPR", exception: "EXC", comment: "CMT", approval: "APR", audit: "AUD",
  event: "EVT", notification: "NTF", material: "MAT", qparam: "QP", receipt: "RCPT", invoice: "INV",
} as const;

export function nextId(db: Tx, prefix: string, pad = 4): string {
  const row = db
    .insert(s.sequences)
    .values({ prefix, value: 1 })
    .onConflictDoUpdate({ target: s.sequences.prefix, set: { value: sql`${s.sequences.value} + 1` } })
    .returning({ value: s.sequences.value })
    .get();
  return `${prefix}-${String(row.value).padStart(pad, "0")}`;
}

export function audit(
  ctx: Ctx,
  action: string,
  entityType: string,
  entityId: string | null,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
  note?: string,
) {
  ctx.db
    .insert(s.auditLogs)
    .values({
      id: nextId(ctx.db, PREFIX.audit, 6),
      actor: ctx.actor,
      actorType: ctx.actorType,
      action,
      entityType,
      entityId,
      before,
      after,
      note: note ?? null,
      at: ctx.now,
    })
    .run();
}

export function event(ctx: Ctx, type: string, title: string, detail?: string, link?: string) {
  ctx.db
    .insert(s.events)
    .values({ id: nextId(ctx.db, PREFIX.event, 6), type, title, detail: detail ?? null, link: link ?? null, at: ctx.now })
    .run();
}

export function notify(
  ctx: Ctx,
  type: string,
  title: string,
  opts: { body?: string; link?: string; severity?: "info" | "warning" | "critical" | "success" } = {},
) {
  ctx.db
    .insert(s.notifications)
    .values({
      id: nextId(ctx.db, PREFIX.notification, 5),
      type,
      title,
      body: opts.body ?? null,
      link: opts.link ?? null,
      severity: opts.severity ?? "info",
      read: false,
      createdAt: ctx.now,
    })
    .run();
}

/** Returns only changed keys between two records (for compact audit entries). */
export function diff<T extends Record<string, unknown>>(before: T, patch: Partial<T>) {
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const k of Object.keys(patch)) {
    if (JSON.stringify(before[k]) !== JSON.stringify(patch[k])) {
      b[k] = before[k];
      a[k] = patch[k];
    }
  }
  return { before: b, after: a, changed: Object.keys(a).length > 0 };
}

export function getSetting<T>(db: Tx, key: string, fallback: T): T {
  const row = db.select().from(s.settings).where(eq(s.settings.key, key)).get();
  return (row?.value as T) ?? fallback;
}

export const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
