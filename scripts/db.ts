/** CLI: `npm run db:reset` — deletes the local SQLite file and re-seeds demonstration data. */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import * as schema from "../src/db/schema";
import { seedDatabase } from "../src/db/seed";

const file = process.env.DATABASE_FILE ?? path.join(process.cwd(), "data", "fibreflow.db");
for (const f of [file, `${file}-wal`, `${file}-shm`]) if (fs.existsSync(f)) fs.rmSync(f);
fs.mkdirSync(path.dirname(file), { recursive: true });
const sqlite = new Database(file);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");
const db = drizzle(sqlite, { schema });
migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
const t = Date.now();
seedDatabase(db);
const counts = ["farmers", "land_parcels", "procurement_orders", "collection_records", "inventory_lots", "production_batches", "product_lots", "sales_orders", "farmer_ledger", "exceptions", "approvals", "sensor_readings", "audit_logs"]
  .map((tb) => `${tb}=${(sqlite.prepare(`select count(*) n from ${tb}`).get() as { n: number }).n}`);
console.log(`Seeded ${file} in ${Date.now() - t} ms\n${counts.join("  ")}`);
