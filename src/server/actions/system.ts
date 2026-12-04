"use server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, getSqlite } from "@/db/client";
import * as s from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { hashPassword } from "@/lib/password";
import { can } from "@/lib/rbac";
import { audit, DomainError, nextId, PREFIX } from "../core";
import { getSessionUser } from "../auth";
import { runAction } from "../action";

export async function markNotificationsRead() {
  const u = await getSessionUser();
  if (!u) return;
  getDb().update(s.notifications).set({ read: true }).where(eq(s.notifications.read, false)).run();
  revalidatePath("/", "layout");
}

/** Wipes every table and replays the deterministic demonstration dataset. Super Administrator only. */
export async function resetDemoData(confirm: string) {
  const u = await getSessionUser();
  if (!u || !can(u.role, "demo:reset")) return { ok: false as const, error: "Only a Super Administrator can reset demo data." };
  if (confirm !== "RESET") return { ok: false as const, error: 'Type "RESET" to confirm.' };
  const db = getDb();
  const raw = getSqlite();
  const tables = raw.prepare("select name from sqlite_master where type='table' and name not like 'sqlite_%' and name not like '__drizzle%'").all() as { name: string }[];
  raw.exec("PRAGMA foreign_keys = OFF");
  for (const t of tables) raw.exec(`DELETE FROM "${t.name}"`);
  raw.exec("PRAGMA foreign_keys = ON");
  seedDatabase(db);
  revalidatePath("/", "layout");
  return { ok: true as const };
}

const SettingSchema = z.object({ key: z.enum(["thresholds", "tariff", "pricingRules", "units", "materialCategories", "productCategories", "company"]), value: z.unknown() });
export async function updateSetting(input: unknown) {
  return runAction("admin:manage", SettingSchema, input, (ctx, d) => {
    const before = ctx.db.select().from(s.settings).where(eq(s.settings.key, d.key)).get();
    ctx.db.insert(s.settings).values({ key: d.key, value: d.value as object, updatedAt: ctx.now }).onConflictDoUpdate({ target: s.settings.key, set: { value: d.value as object, updatedAt: ctx.now } }).run();
    audit(ctx, "settings.update", "setting", d.key, { value: before?.value ?? null }, { value: d.value });
  }, { message: "Settings saved" });
}

const UserSchema = z.object({ name: z.string().trim().min(2), email: z.string().trim().toLowerCase().email(), role: z.string(), title: z.string().optional() });
export async function createAdminUser(input: unknown) {
  return runAction("admin:manage", UserSchema, input, (ctx, d) => {
    const exists = ctx.db.select().from(s.users).where(eq(s.users.email, d.email)).get();
    if (exists) throw new DomainError("A user with this email already exists");
    const id = nextId(ctx.db, PREFIX.user, 3);
    ctx.db.insert(s.users).values({ id, name: d.name, email: d.email, role: d.role, title: d.title ?? null, passwordHash: hashPassword("fibreflow-demo"), status: "active", createdAt: ctx.now }).run();
    audit(ctx, "user.create", "user", id, null, { name: d.name, email: d.email, role: d.role });
    return { id };
  }, { message: "Administrator created (password: fibreflow-demo)" });
}

export async function setUserStatus(input: unknown) {
  return runAction("admin:manage", z.object({ id: z.string(), status: z.enum(["active", "disabled"]), role: z.string().optional() }), input, (ctx, d, me) => {
    if (d.id === me.id && d.status === "disabled") throw new DomainError("You cannot disable your own account");
    const u = ctx.db.select().from(s.users).where(eq(s.users.id, d.id)).get();
    const patch: Partial<typeof s.users.$inferInsert> = { status: d.status };
    if (d.role) patch.role = d.role;
    ctx.db.update(s.users).set(patch).where(eq(s.users.id, d.id)).run();
    audit(ctx, "user.update", "user", d.id, { status: u?.status, role: u?.role }, patch);
  }, { message: "User updated" });
}

const MaterialSchema = z.object({ name: z.string().trim().min(2), category: z.string().min(2), description: z.string().optional() });
export async function createMaterial(input: unknown) {
  return runAction("admin:manage", MaterialSchema, input, (ctx, d) => {
    const id = nextId(ctx.db, PREFIX.material, 3);
    ctx.db.insert(s.materialTypes).values({ id, name: d.name, category: d.category, unit: "kg", description: d.description ?? null, active: true }).run();
    audit(ctx, "material.create", "material_type", id, null, d);
    return { id };
  }, { message: "Material type added" });
}
