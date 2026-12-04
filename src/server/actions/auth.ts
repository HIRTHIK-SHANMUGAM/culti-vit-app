"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { verifyPassword } from "@/lib/password";
import { audit } from "../core";
import { createSessionToken, getSessionUser, SESSION_COOKIE } from "../auth";

const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
  remember: z.boolean().optional(),
});

async function startSession(userId: string, name: string, remember: boolean) {
  const { token, exp } = createSessionToken(userId, remember ? 14 : 1);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production", expires: remember ? new Date(exp) : undefined });
  const db = getDb();
  const now = new Date().toISOString();
  db.update(s.users).set({ lastLoginAt: now }).where(eq(s.users.id, userId)).run();
  audit({ db, actor: name, actorType: "admin", now }, "auth.login", "user", userId, null, null);
}

export async function loginAction(input: unknown): Promise<{ ok: false; error: string; field?: string } | { ok: true }> {
  const parsed = LoginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message, field: String(parsed.error.issues[0].path[0]) };
  const u = getDb().select().from(s.users).where(eq(s.users.email, parsed.data.email)).get();
  if (!u || !verifyPassword(parsed.data.password, u.passwordHash)) return { ok: false, error: "Incorrect email or password." };
  if (u.status !== "active") return { ok: false, error: "This account is disabled." };
  await startSession(u.id, u.name, !!parsed.data.remember);
  return { ok: true };
}

/** Demonstration shortcut: enter as a predefined role without typing credentials. */
export async function demoLoginAction(role: string) {
  const u = getDb().select().from(s.users).where(eq(s.users.role, role)).get();
  if (!u) return { ok: false as const, error: "Unknown demo role" };
  await startSession(u.id, u.name, true);
  return { ok: true as const };
}

export async function switchRoleAction(role: string) {
  const current = await getSessionUser();
  if (!current) redirect("/login");
  return demoLoginAction(role);
}

export async function logoutAction() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}
