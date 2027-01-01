// Guards the correction write path against schema drift and against quietly
// widening what a correction may change.
//
// The column list in correction-repo.ts has to be written out by hand, because
// `insert into entities select *` cannot let `id` default and must not copy
// `superseded_at`. A hand-written list goes stale the moment a migration adds a
// column, and the failure is silent: the new column is simply dropped from every
// corrected entry. So the list is derived here from the migrations themselves and
// compared, rather than re-typed.

import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  CARRIED_COLUMNS,
  CORRECTABLE_COLUMNS,
  CorrectionError,
  buildCorrectionInsert,
  STATEMENTS,
} from "@/lib/db/correction-repo.ts";

const MIGRATIONS = join(process.cwd(), "migrations");

/** Columns that identify a version rather than describe the thing. Never carried. */
const VERSION_IDENTITY = ["id", "recorded_at", "superseded_at", "supersedes"];

/** Every column of `entities`, read out of the migrations. */
function entityColumnsFromMigrations(): string[] {
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
  const columns: string[] = [];

  for (const file of files) {
    const sql = readFileSync(join(MIGRATIONS, file), "utf8");

    const created = /create table if not exists entities \(([\s\S]*?)\n\);/.exec(sql);
    if (created?.[1]) {
      for (const line of created[1].split("\n")) {
        const bare = line.trim();
        if (!bare || bare.startsWith("--") || bare.startsWith("constraint")) continue;
        const name = /^([a-z_]+)\s/.exec(bare);
        if (name?.[1]) columns.push(name[1]);
      }
    }

    // Deliberately loose: `if not exists` optional, case-insensitive, and
    // `public.entities` accepted. The first version of this parser matched only the
    // exact lowercase spelling the existing migrations happen to use, so a
    // migration 009 written in capitals, or against `public.entities`, or without
    // `if not exists`, would have left the count at 34 and every assertion green
    // while the new column was dropped from every corrected entry.
    for (const m of sql.matchAll(/alter\s+table\s+(?:public\.)?entities\s+add\s+column\s+(?:if\s+not\s+exists\s+)?["']?([a-z_]+)/gi)) {
      if (m[1]) columns.push(m[1].toLowerCase());
    }
  }
  return columns;
}

/** Every `add column` against entities, however spelled - the parser must see them all. */
function addColumnStatementCount(): number {
  return readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .reduce((n, f) => {
      const sql = readFileSync(join(MIGRATIONS, f), "utf8");
      return n + [...sql.matchAll(/alter\s+table\s+(?:public\.)?entities\s+add\s+column/gi)].length;
    }, 0);
}

describe("the correction write path carries every entity column", () => {
  it("finds the whole table in the migrations, not a fragment", () => {
    const columns = entityColumnsFromMigrations();
    // 36 measured against the live database on 1 Jan 2027 (34 on 29 Dec 2026, plus
    // media_width and media_height from migration 009). A parser that silently
    // matched nothing would pass every set comparison below, so pin the count.
    expect(columns.length).toBe(36);
    expect(new Set(columns).size).toBe(36);
    for (const identity of VERSION_IDENTITY) expect(columns).toContain(identity);
  });

  it("parses every add-column statement the migrations contain, whatever its spelling", () => {
    const parsed = entityColumnsFromMigrations();
    const declared = /create table if not exists entities \(/.test(
      readFileSync(join(MIGRATIONS, "001_init.sql"), "utf8"),
    );
    expect(declared).toBe(true);
    // 20 columns are added by 003, 004, 005, 007 and 009; the other 16 are in 001's
    // CREATE TABLE. A statement the parser cannot see is a column silently dropped.
    expect(addColumnStatementCount()).toBe(20);
    expect(parsed.length - 20).toBe(16);
  });

  it("carries every column that is not part of the version's identity", () => {
    const expected = entityColumnsFromMigrations().filter((c) => !VERSION_IDENTITY.includes(c));
    expect([...CARRIED_COLUMNS].sort()).toEqual([...expected].sort());
  });

  it("carries no column that identifies the version", () => {
    for (const identity of VERSION_IDENTITY) {
      expect(CARRIED_COLUMNS as readonly string[]).not.toContain(identity);
    }
  });

  it("only offers correctable columns that exist and are carried", () => {
    for (const column of Object.keys(CORRECTABLE_COLUMNS)) {
      expect(CARRIED_COLUMNS as readonly string[]).toContain(column);
    }
  });

  it("does not let a correction change the slug, the status or the provenance", () => {
    // A slug change is a new entry, not a correction; status belongs to moderation;
    // origin_tag and contributor_id are the provenance the archive is built on.
    for (const column of ["slug", "status", "origin_tag", "contributor_id"]) {
      expect(Object.keys(CORRECTABLE_COLUMNS)).not.toContain(column);
    }
  });

  it("casts the two year columns to int, not text", () => {
    expect(CORRECTABLE_COLUMNS.temporal_from).toBe("int");
    expect(CORRECTABLE_COLUMNS.temporal_to).toBe("int");
  });
});

describe("buildCorrectionInsert", () => {
  const base = { slug: "x", reason: "r", actor: "a" };

  it("carries unchanged columns from the previous row and binds the changed one", () => {
    const { text, values } = buildCorrectionInsert({ ...base, changes: { label: "Beetham Tower" } }, 63);
    expect(values).toEqual([63, "Beetham Tower"]);
    expect(text).toContain("$2::text");
    expect(text).toContain("prev.summary");
    expect(text).toContain("prev.gallery");
    // The link half of close-and-link.
    expect(text).toContain("supersedes");
    expect(text).toContain("prev.id");
  });

  it("selects exactly one expression per carried column, plus supersedes", () => {
    const { text } = buildCorrectionInsert({ ...base, changes: { community: "c" } }, 1);
    const selected = /select ([\s\S]*?)\n\s+from entities prev/.exec(text);
    expect(selected).not.toBeNull();
    expect(String(selected?.[1]).split(",").length).toBe(CARRIED_COLUMNS.length + 1);
  });

  it("casts a year to int so an untyped parameter cannot resolve to text", () => {
    const { text, values } = buildCorrectionInsert({ ...base, changes: { temporal_to: 1996 } }, 7);
    expect(text).toContain("::int");
    expect(text).not.toContain("1996");
    expect(values).toEqual([7, 1996]);
  });

  it("refuses a column that is not correctable", () => {
    expect(() => buildCorrectionInsert({ ...base, changes: { slug: "other" } }, 1)).toThrow(CorrectionError);
    expect(() => buildCorrectionInsert({ ...base, changes: { status: "removed" } }, 1)).toThrow(/not correctable/);
    expect(() => buildCorrectionInsert({ ...base, changes: { nonsense: "x" } }, 1)).toThrow(CorrectionError);
  });

  it("refuses a correction that changes nothing", () => {
    expect(() => buildCorrectionInsert({ ...base, changes: {} }, 1)).toThrow(/must change something/);
  });

  it("carries a null forward rather than skipping the column", () => {
    const { values } = buildCorrectionInsert({ ...base, changes: { temporal_to: null } }, 4);
    expect(values).toEqual([4, null]);
  });
});

describe("the statements the correction runs", () => {
  it("closes the previous version only while it is still current", () => {
    expect(STATEMENTS.CLOSE_PREV).toContain("superseded_at is null");
    expect(STATEMENTS.CLOSE_PREV).toContain("set superseded_at = now()");
  });

  it("locks the row it is about to close", () => {
    expect(STATEMENTS.FIND_CURRENT).toContain("for update");
  });

  it("re-points every live edge on both ends, then closes the old ones", () => {
    expect(STATEMENTS.REPOINT_EDGES).toContain("when src = $1 then $2");
    expect(STATEMENTS.REPOINT_EDGES).toContain("when dst = $1 then $2");
    // Reified edge attributes travel with the edge, or the correction loses them.
    expect(STATEMENTS.REPOINT_EDGES).toContain("rel, confidence, source");
    expect(STATEMENTS.CLOSE_OLD_EDGES).toContain("src = $1 or dst = $1");
  });

  it("writes the ledger row against the new version", () => {
    expect(STATEMENTS.LEDGER).toContain("'corrected'");
    expect(STATEMENTS.LEDGER).toContain("decision_ledger");
  });
});
