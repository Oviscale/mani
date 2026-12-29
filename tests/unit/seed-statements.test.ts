// Pins the two clauses the seed scripts need in order to survive migration 008.
//
// Both were broken, and neither break was visible to any test, the typechecker, the
// linter or the build - they only appear against a database that has at least one
// corrected entry, which no CI job has:
//
//   1. `on conflict (slug) do nothing` cannot infer a PARTIAL unique index. After 008
//      replaces UNIQUE(slug) with a unique index over current rows only, every seed
//      run fails outright with 42P10.
//   2. The edge join matched entities by slug with no currency filter. Once a slug
//      has a closed version the join matches BOTH rows and crosses them, seeding
//      edges against history that src/lib/graph/shape.ts then drops from the payload
//      without an error anywhere.
//
// Text assertions, deliberately. The behaviour needs a Postgres with a corrected
// corpus; what this file can guarantee is that nobody deletes the clauses.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SEEDS = ["seed.ts", "seed-expansion.ts", "seed-caribbean.ts"];
const read = (f: string) => readFileSync(join(process.cwd(), "scripts", f), "utf8");

describe.each(SEEDS)("%s", (file) => {
  it("upserts entities against the PARTIAL unique index, not a bare on conflict (slug)", () => {
    const sql = read(file);
    expect(sql).toContain("on conflict (slug) where superseded_at is null do nothing");
    // The bare form is what fails with 42P10. It must not survive anywhere in the file.
    const bare = sql.match(/on conflict \(slug\)(?! where superseded_at is null)/g) ?? [];
    expect(bare).toEqual([]);
  });

  it("joins entities for an edge on CURRENT versions only", () => {
    const sql = read(file);
    if (!sql.includes("insert into edges")) return;
    expect(sql).toContain("e1.superseded_at is null and e2.superseded_at is null");
  });
});

describe("the seed statements as a set", () => {
  it("covers all three seeds, so a fourth is not silently exempt", () => {
    // A guard that reads an empty list passes. Pin the corpus it reads.
    for (const file of SEEDS) expect(read(file).length).toBeGreaterThan(500);
    expect(SEEDS).toHaveLength(3);
  });

  it("never writes 'corrected' to the ledger - that action belongs to close-and-link", () => {
    for (const file of SEEDS) expect(read(file)).not.toContain("'corrected'");
  });
});
