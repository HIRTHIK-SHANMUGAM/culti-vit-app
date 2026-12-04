import "server-only";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import fs from "node:fs";
import path from "node:path";
import * as schema from "./schema";
import { seedDatabase } from "./seed";

import type { DB } from "@/server/core";
export type { DB };

const g = globalThis as unknown as { __ffdb?: DB; __ffsqlite?: Database.Database };

export function openDatabase(file: string): { db: DB; sqlite: Database.Database } {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  return { db, sqlite };
}

/** Lazily opens the database, applies migrations and seeds demonstration data on first run. */
export function getDb(): DB {
  if (g.__ffdb) return g.__ffdb;
  const file = process.env.DATABASE_FILE ?? path.join(process.cwd(), "data", "fibreflow.db");
  const { db, sqlite } = openDatabase(file);
  const hasUsers = sqlite.prepare("select count(*) as n from users").get() as { n: number };
  if (!hasUsers.n) seedDatabase(db);
  g.__ffdb = db;
  g.__ffsqlite = sqlite;
  return db;
}

/** Raw better-sqlite3 handle (used for whole-database maintenance such as demo resets). */
export function getSqlite(): Database.Database {
  getDb();
  return g.__ffsqlite!;
}
