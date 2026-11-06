import { describe, expect, it } from "vitest";
import { checksum, planMigrations, MigrationChecksumError, parseMigrationFilename } from "@/lib/db/migrations";

const files = [
  { version: "001", name: "001_init.sql", sql: "create table a();" },
  { version: "002", name: "002_more.sql", sql: "create table b();" },
].map((f) => ({ ...f, checksum: checksum(f.sql) }));

describe("checksum", () => {
  it("is the hex SHA-256 of the file text", () => {
    expect(checksum("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("parseMigrationFilename", () => {
  it("extracts the numeric version", () => {
    expect(parseMigrationFilename("003_add_index.sql")).toBe("003");
  });

  it.each(["init.sql", "003_add.txt", "3_x.sql"])("returns null for %s", (n) => {
    expect(parseMigrationFilename(n)).toBeNull();
  });
});

describe("planMigrations", () => {
  it("returns every file when none is applied", () => {
    expect(planMigrations(files, []).map((f) => f.version)).toEqual(["001", "002"]);
  });

  it("returns only pending files", () => {
    expect(planMigrations(files, [{ version: "001", checksum: files[0]!.checksum }]).map((f) => f.version)).toEqual([
      "002",
    ]);
  });

  it("returns nothing when all are applied", () => {
    const applied = files.map((f) => ({ version: f.version, checksum: f.checksum }));
    expect(planMigrations(files, applied)).toEqual([]);
  });

  it("refuses to run when an applied file's checksum changed (tamper-evident)", () => {
    expect(() => planMigrations(files, [{ version: "001", checksum: "deadbeef" }])).toThrow(MigrationChecksumError);
  });

  it("refuses to run when an applied migration file is missing", () => {
    expect(() => planMigrations(files, [{ version: "000", checksum: "x" }])).toThrow(/missing/i);
  });

  it("sorts pending files by version", () => {
    expect(planMigrations([files[1]!, files[0]!], []).map((f) => f.version)).toEqual(["001", "002"]);
  });
});
