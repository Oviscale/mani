import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadMigrationFiles } from "../../scripts/migrate.ts";
import { parseMigrationFilename, planMigrations } from "@/lib/db/migrations";

const migrationsDir = path.resolve(import.meta.dirname, "../../migrations");
const NAME = "002_ledger_immutable.sql";

function ledgerSql(): string {
  return readFileSync(path.join(migrationsDir, NAME), "utf8");
}

// Drop comments, split into statements, collapse whitespace, so assertions see real SQL only.
function statements(sql: string): string[] {
  return sql
    .replace(/--.*$/gm, "")
    .split(";")
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

describe("002_ledger_immutable.sql", () => {
  it("is a valid migration file in the migrations folder", () => {
    expect(parseMigrationFilename(NAME)).toBe("002");
    expect(loadMigrationFiles(migrationsDir).map((f) => f.name)).toContain(NAME);
  });

  it("runs after 001_init.sql", () => {
    const all = loadMigrationFiles(migrationsDir);
    const init = all.find((f) => f.version === "001");
    expect(init).toBeDefined();
    const pending = planMigrations(all, [{ version: "001", checksum: init!.checksum }]);
    expect(pending.map((f) => f.name)).toEqual([NAME]);
  });

  it.each(["update", "delete", "truncate"])("installs a BEFORE %s trigger on decision_ledger", (op) => {
    const triggers = statements(ledgerSql()).filter((s) =>
      new RegExp(`^create trigger \\w+ before ${op} on decision_ledger `, "i").test(s),
    );
    expect(triggers).toHaveLength(1);
    expect(triggers[0]).toMatch(/execute function decision_ledger_block_mutation\(\)$/i);
  });

  it("defines the trigger function as a plpgsql trigger that raises an exception", () => {
    expect(ledgerSql()).toMatch(
      /create or replace function decision_ledger_block_mutation\(\)\s+returns trigger\s+language plpgsql/i,
    );
    expect(ledgerSql()).toMatch(/raise exception/i);
  });

  it("does not drop or alter the decision_ledger table (forward-only)", () => {
    const sql = statements(ledgerSql()).join("; ");
    expect(sql).not.toMatch(/\bdrop table\b/i);
    expect(sql).not.toMatch(/\balter table decision_ledger\b/i);
  });
});
