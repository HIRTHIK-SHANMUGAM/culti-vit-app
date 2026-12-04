import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { can, type Permission, type Role } from "@/lib/rbac";

export const SESSION_COOKIE = "ff_session";
const SECRET = process.env.SESSION_SECRET || "fibreflow-local-demo-secret-change-me";

function sign(payload: string) {
  return createHmac("sha256", SECRET).update(payload).digest("base64url");
}

export function createSessionToken(userId: string, days: number) {
  const exp = Date.now() + days * 86_400_000;
  const payload = `${userId}.${exp}`;
  return { token: `${payload}.${sign(payload)}`, exp };
}

function readToken(token: string | undefined) {
  if (!token) return null;
  const i = token.lastIndexOf(".");
  if (i < 0) return null;
  const payload = token.slice(0, i);
  const sig = token.slice(i + 1);
  const expected = sign(payload);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const [userId, exp] = payload.split(".");
  if (!userId || Number(exp) < Date.now()) return null;
  return userId;
}

export type SessionUser = { id: string; name: string; email: string; role: Role; title: string | null };

export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const userId = readToken(jar.get(SESSION_COOKIE)?.value);
  if (!userId) return null;
  const u = getDb().select().from(s.users).where(eq(s.users.id, userId)).get();
  if (!u || u.status !== "active") return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role as Role, title: u.title };
}

export async function requireUser(): Promise<SessionUser> {
  const u = await getSessionUser();
  if (!u) redirect("/login");
  return u;
}

/** For pages: redirects to an access-denied page when the role lacks the view permission. */
export async function requirePage(perm: Permission): Promise<SessionUser> {
  const u = await requireUser();
  if (!can(u.role, perm)) redirect(`/forbidden?need=${encodeURIComponent(perm)}`);
  return u;
}
