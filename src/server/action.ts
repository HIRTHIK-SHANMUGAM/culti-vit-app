import "server-only";
import { revalidatePath } from "next/cache";
import { z, ZodError } from "zod";
import { getDb } from "@/db/client";
import { can, type Permission } from "@/lib/rbac";
import { DomainError, type Ctx } from "./core";
import { getSessionUser, type SessionUser } from "./auth";

export type ActionResult<T = unknown> = { ok: true; data: T; message?: string } | { ok: false; error: string; fieldErrors?: Record<string, string> };

/**
 * Wraps a server action with: authentication → permission check → Zod validation →
 * a single database transaction → audit-ready context → cache revalidation.
 * Every mutation in the app goes through this function, so the backend never trusts the UI.
 */
export async function runAction<S extends z.ZodType, T>(
  perm: Permission | Permission[],
  schema: S,
  input: unknown,
  fn: (ctx: Ctx, data: z.infer<S>, user: SessionUser) => T,
  opts: { message?: string } = {},
): Promise<ActionResult<T>> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Your session has expired. Please sign in again." };
  const perms = Array.isArray(perm) ? perm : [perm];
  if (!perms.some((p) => can(user.role, p))) return { ok: false, error: `Your role (${user.role.replace(/_/g, " ")}) is not permitted to perform this action.` };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return zodFail(parsed.error);
  try {
    const db = getDb();
    const data = db.transaction((tx) => fn({ db: tx, actor: user.name, actorType: "admin", now: new Date().toISOString() }, parsed.data, user));
    revalidatePath("/", "layout");
    return { ok: true, data, message: opts.message };
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, error: e.message };
    if (e instanceof ZodError) return zodFail(e);
    console.error(e);
    return { ok: false, error: "Unexpected error — the change was not saved." };
  }
}

function zodFail(err: ZodError): ActionResult<never> {
  const fieldErrors: Record<string, string> = {};
  for (const i of err.issues) fieldErrors[i.path.join(".")] ??= i.message;
  const first = err.issues[0];
  return { ok: false, error: first ? `${first.path.join(".") || "Input"}: ${first.message}` : "Invalid input", fieldErrors };
}
