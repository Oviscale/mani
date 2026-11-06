// Applies migrations/*.sql over DATABASE_URL_UNPOOLED (direct connection).
// Usage: node --env-file=.env.local scripts/migrate.ts
// Refuses to run if an already-applied file's checksum has changed.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Pool } from "@neondatabase/serverless";
import { checksum, parseMigrationFilename, planMigrations, type MigrationFile } from "../src/lib/db/migrations.ts";

const MIGRATION_LOCK = 724_001; // arbitrary constant advisory lock key for migrations

export function loadMigrationFiles(dir: string): MigrationFile[] {
  return readdirSync(dir)
    .filter((n) => n.endsWith(".sql"))
    .map((name) => {
      const version = parseMigrationFilename(name);
      if (!version) throw new Error(`Bad migration filename: ${name}`);
      const sql = readFileSync(path.join(dir, name), "utf8");
      return { version, name, sql, checksum: checksum(sql) };
    });
}

export async function migrate(connectionString: string, dir: string): Promise<string[]> {
  const pool = new Pool({ connectionString });
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK]);
    await client.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         version text PRIMARY KEY,
         name text NOT NULL,
         checksum text NOT NULL,
         applied_at timestamptz NOT NULL DEFAULT now())`,
    );
    const applied = (await client.query("SELECT version, checksum FROM schema_migrations ORDER BY version")).rows as {
      version: string;
      checksum: string;
    }[];
    const pending = planMigrations(loadMigrationFiles(dir), applied);
    for (const f of pending) {
      await client.query("BEGIN");
      try {
        await client.query(f.sql);
        await client.query("INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3)", [
          f.version,
          f.name,
          f.checksum,
        ]);
        await client.query("COMMIT");
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      }
    }
    return pending.map((f) => f.name);
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK]).catch(() => undefined);
    client.release();
    await pool.end();
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const url = process.env.DATABASE_URL_UNPOOLED;
  if (!url) {
    console.error(JSON.stringify({ level: "error", msg: "DATABASE_URL_UNPOOLED is not set" }));
    process.exit(1);
  }
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../migrations");
  migrate(url, dir)
    .then((applied) => console.log(JSON.stringify({ level: "info", msg: "migrations complete", applied })))
    .catch((e: unknown) => {
      console.error(JSON.stringify({ level: "error", msg: "migration failed", error: e instanceof Error ? e.message : String(e) }));
      process.exit(1);
    });
}
