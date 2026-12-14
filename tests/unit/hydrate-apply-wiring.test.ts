import { describe, expect, it } from "vitest";
import { applyHydration, type ApplyClient, type ApplyRow } from "@/lib/content/hydrate-apply";

/** Records every statement, so a test can assert which slugs reached the database. */
function fakeClient(opts: { missing?: string[] } = {}) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const client: ApplyClient = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql.startsWith("update entities") || sql.startsWith("UPDATE entities")) {
        const slug = params[params.length - 1];
        const gone = opts.missing?.includes(String(slug));
        return { rowCount: gone ? 0 : 1, rows: [] };
      }
      if (sql.startsWith("select id from entities")) return { rowCount: 1, rows: [{ id: 42 }] };
      return { rowCount: 0, rows: [] };
    },
  };
  // The slug written by a row is its update statement's last parameter.
  const written = () =>
    calls
      .filter((c) => c.sql.startsWith("update entities"))
      .map((c) => String(c.params[c.params.length - 1]));
  const ledgerReasons = () =>
    calls.filter((c) => c.sql.startsWith("insert into decision_ledger")).map((c) => String(c.params[1]));
  return { client, calls, written, ledgerReasons };
}

function row(slug: string, problems: string[] = [], hasImage = false): ApplyRow {
  return {
    slug,
    problems,
    build: () => ({
      statement: { sql: "update entities set summary = $1 where slug = $2", params: [`body of ${slug}`, slug] },
      ledgerReason: `hydrated: 3 refs, ${hasImage ? 1 : 0} image(s)`,
      hasImage,
    }),
  };
}

describe("applyHydration wiring", () => {
  it("writes only the entries the gate allows", async () => {
    const f = fakeClient();
    const summary = await applyHydration(f.client, [
      row("alan-turing"),
      row("bad-one", ["reference title is empty"]),
      row("joy-division"),
      row("also-bad", ["summary too short", "no sections"]),
    ]);

    // The assertion the old code could not make: the blocked slugs never reach
    // the database at all. Iterating `checked` instead of `writable` fails here.
    expect(f.written()).toEqual(["alan-turing", "joy-division"]);
    expect(f.written()).not.toContain("bad-one");
    expect(f.written()).not.toContain("also-bad");
    expect(summary.updated).toBe(2);
    expect(summary.skipped).toEqual(["bad-one", "also-bad"]);
  });

  it("does not even build a statement for a blocked entry", async () => {
    let built = 0;
    const f = fakeClient();
    const blocked: ApplyRow = {
      slug: "bad-one",
      problems: ["reference title is empty"],
      build: () => {
        built += 1;
        return { statement: { sql: "update entities set summary = $1 where slug = $2", params: ["x", "bad-one"] }, ledgerReason: "r", hasImage: false };
      },
    };
    await applyHydration(f.client, [blocked, row("ok-one")]);
    expect(built).toBe(0);
  });

  it("every write is wrapped in BEGIN and COMMIT, and the ledger is written once per entry", async () => {
    const f = fakeClient();
    await applyHydration(f.client, [row("a"), row("b")]);
    const verbs = f.calls.map((c) => c.sql).filter((s) => s === "BEGIN" || s === "COMMIT" || s === "ROLLBACK");
    expect(verbs).toEqual(["BEGIN", "COMMIT", "BEGIN", "COMMIT"]);
    expect(f.ledgerReasons()).toHaveLength(2);
  });

  it("a row that matches nothing is rolled back, recorded as notFound, and does not count as updated", async () => {
    const f = fakeClient({ missing: ["ghost"] });
    const summary = await applyHydration(f.client, [row("ghost"), row("real")]);
    expect(summary.notFound).toEqual(["ghost"]);
    expect(summary.updated).toBe(1);
    const verbs = f.calls.map((c) => c.sql).filter((s) => s === "BEGIN" || s === "COMMIT" || s === "ROLLBACK");
    expect(verbs).toEqual(["BEGIN", "ROLLBACK", "BEGIN", "COMMIT"]);
    // No ledger row for an entry that was not written.
    expect(f.ledgerReasons()).toHaveLength(1);
  });

  it("counts images separately from updates", async () => {
    const f = fakeClient();
    const summary = await applyHydration(f.client, [row("a", [], true), row("b", [], false), row("c", [], true)]);
    expect(summary.updated).toBe(3);
    expect(summary.withImage).toBe(2);
  });

  it("an error mid-write rolls back and propagates rather than being swallowed", async () => {
    const calls: string[] = [];
    const client: ApplyClient = {
      async query(sql) {
        calls.push(sql);
        if (sql.startsWith("update entities")) throw new Error("connection reset");
        return { rowCount: 1, rows: [{ id: 1 }] };
      },
    };
    await expect(applyHydration(client, [row("a")])).rejects.toThrow("connection reset");
    expect(calls).toContain("ROLLBACK");
    expect(calls).not.toContain("COMMIT");
  });

  it("writes nothing at all when every entry is blocked", async () => {
    const f = fakeClient();
    const summary = await applyHydration(f.client, [row("x", ["p"]), row("y", ["p"])]);
    expect(f.calls).toEqual([]);
    expect(summary.updated).toBe(0);
    expect(summary.skipped).toEqual(["x", "y"]);
  });
});
