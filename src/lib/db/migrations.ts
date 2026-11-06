// Migration ledger: numbered .sql files with a SHA-256 checksum per applied file.
// No imports outside node built-ins, so scripts/migrate.ts can run it with plain node.
import { createHash } from "node:crypto";

export interface MigrationFile {
  version: string;
  name: string;
  sql: string;
  checksum: string;
}

export interface AppliedMigration {
  version: string;
  checksum: string;
}

export class MigrationChecksumError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MigrationChecksumError";
  }
}

export function checksum(sql: string): string {
  return createHash("sha256").update(sql, "utf8").digest("hex");
}

export function parseMigrationFilename(name: string): string | null {
  const m = /^(\d{3})_[a-z0-9_]+\.sql$/.exec(name);
  return m ? m[1]! : null;
}

/** Returns pending files in version order. Throws if an applied file changed or disappeared. */
export function planMigrations(files: readonly MigrationFile[], applied: readonly AppliedMigration[]): MigrationFile[] {
  const byVersion = new Map(files.map((f) => [f.version, f]));
  for (const a of applied) {
    const f = byVersion.get(a.version);
    if (!f) throw new MigrationChecksumError(`Applied migration ${a.version} is missing from the migrations folder`);
    if (f.checksum !== a.checksum) {
      throw new MigrationChecksumError(`Migration ${f.name} changed after it was applied (checksum mismatch)`);
    }
  }
  const done = new Set(applied.map((a) => a.version));
  return files.filter((f) => !done.has(f.version)).sort((a, b) => a.version.localeCompare(b.version));
}
