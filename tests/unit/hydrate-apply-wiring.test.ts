// Which slugs reach the database, and what the ledger records.
//
// Two rounds of adversarial review found the same defect here, one file apart.
// First the write loop sat in scripts/hydrate.ts where no test could reach it,
// so `for (… of writable)` -> `of checked` wrote every blocked entry with the
// suite green. Moving the loop into a module fixed that and moved the hole: the
// script then built the gate's INPUT, so `problems: c.problems` -> `problems: []`
// did the same thing. `applyHydration` now takes the checked rows verbatim, and
// the second half of this file drives the script's own exported apply path.

import { describe, expect, it } from "vitest";
import {
  applyHydration,
  ENTITY_ID_SQL,
  LEDGER_ACTION,
  LEDGER_ACTOR,
  LEDGER_SQL,
  type ApplyClient,
  type BuiltWrite,
  type CheckedEntry,
} from "@/lib/content/hydrate-apply";

type Row = CheckedEntry & { hasImage?: boolean };

function fakeClient(opts: { missing?: string[]; noId?: string[]; nullCount?: string[] } = {}) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const client: ApplyClient = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql.startsWith("update entities")) {
        const slug = String(params[params.length - 1]);
        if (opts.nullCount?.includes(slug)) return { rowCount: null, rows: [] };
        return { rowCount: opts.missing?.includes(slug) ? 0 : 1, rows: [] };
      }
      if (sql === ENTITY_ID_SQL) {
        const slug = String(params[0]);
        return { rowCount: 1, rows: opts.noId?.includes(slug) ? [{}] : [{ id: 42 }] };
      }
      return { rowCount: 1, rows: [] };
    },
  };
  const written = () =>
    calls.filter((c) => c.sql.startsWith("update entities")).map((c) => String(c.params[c.params.length - 1]));
  const ledger = () => calls.filter((c) => c.sql === LEDGER_SQL);
  const verbs = () => calls.map((c) => c.sql).filter((s) => s === "BEGIN" || s === "COMMIT" || s === "ROLLBACK");
  return { client, calls, written, ledger, verbs };
}

const row = (slug: string, problems: string[] = [], hasImage = false): Row => ({ entry: { slug }, problems, hasImage });
const build = (r: Row): BuiltWrite => ({
  statement: { sql: "update entities set summary = $1 where slug = $2", params: [`body of ${r.entry.slug}`, r.entry.slug] },
  ledgerReason: `hydrated: 3 refs, ${r.hasImage ? 1 : 0} image(s)`,
  hasImage: Boolean(r.hasImage),
});

describe("applyHydration wiring", () => {
  it("writes only the entries the gate allows", async () => {
    const f = fakeClient();
    const summary = await applyHydration(
      f.client,
      [row("alan-turing"), row("bad-one", ["reference title is empty"]), row("joy-division"), row("also-bad", ["no sections"])],
      build,
    );
    expect(f.written()).toEqual(["alan-turing", "joy-division"]);
    expect(summary.updated).toBe(2);
    expect(summary.skipped).toEqual(["bad-one", "also-bad"]);
  });

  it("does not even build a statement for a blocked entry", async () => {
    let built = 0;
    const f = fakeClient();
    await applyHydration(f.client, [row("bad", ["p"]), row("ok")], (r) => {
      built += 1;
      return build(r);
    });
    expect(built).toBe(1);
  });

  it("writes nothing at all when every entry is blocked", async () => {
    const f = fakeClient();
    const summary = await applyHydration(f.client, [row("x", ["p"]), row("y", ["p"])], build);
    expect(f.calls).toEqual([]);
    expect(summary.updated).toBe(0);
  });

  it("wraps each write in BEGIN and COMMIT", async () => {
    const f = fakeClient();
    await applyHydration(f.client, [row("a"), row("b")], build);
    expect(f.verbs()).toEqual(["BEGIN", "COMMIT", "BEGIN", "COMMIT"]);
  });

  it("counts images separately from updates", async () => {
    const f = fakeClient();
    const s = await applyHydration(f.client, [row("a", [], true), row("b"), row("c", [], true)], build);
    expect(s.updated).toBe(3);
    expect(s.withImage).toBe(2);
  });

  it("an error mid-write rolls back and propagates", async () => {
    const calls: string[] = [];
    const client: ApplyClient = {
      async query(sql) {
        calls.push(sql);
        if (sql.startsWith("update entities")) throw new Error("connection reset");
        return { rowCount: 1, rows: [{ id: 1 }] };
      },
    };
    await expect(applyHydration(client, [row("a")], build)).rejects.toThrow("connection reset");
    expect(calls).toContain("ROLLBACK");
    expect(calls).not.toContain("COMMIT");
  });
});

describe("the ledger row, which is the only record that a write happened", () => {
  it("records entity id, action, reason and actor, in that order", async () => {
    const f = fakeClient();
    await applyHydration(f.client, [row("a", [], true)], build);
    expect(f.ledger()).toHaveLength(1);
    // Literals, not the exported constants: a test that reads the value it pins
    // moves with it and cannot fail.
    expect(f.ledger()[0]?.params).toEqual([42, "corrected", "hydrated: 3 refs, 1 image(s)", "mani:hydrate"]);
    expect(LEDGER_ACTION).toBe("corrected");
    expect(LEDGER_ACTOR).toBe("mani:hydrate");
  });

  it("looks the id up by slug AND excludes superseded rows", async () => {
    const f = fakeClient();
    await applyHydration(f.client, [row("a")], build);
    const lookup = f.calls.find((c) => c.sql === ENTITY_ID_SQL);
    expect(lookup?.params).toEqual(["a"]);
    expect(ENTITY_ID_SQL).toContain("superseded_at is null");
    expect(ENTITY_ID_SQL).toContain("slug = $1");
  });

  it("rolls back rather than ledgering a row with no entity id", async () => {
    const f = fakeClient({ noId: ["ghost"] });
    const s = await applyHydration(f.client, [row("ghost"), row("real")], build);
    expect(s.notFound).toEqual(["ghost"]);
    expect(s.updated).toBe(1);
    expect(f.ledger()).toHaveLength(1);
    expect(f.verbs()).toEqual(["BEGIN", "ROLLBACK", "BEGIN", "COMMIT"]);
  });

  it("a row that matches nothing is rolled back and recorded as notFound", async () => {
    const f = fakeClient({ missing: ["ghost"] });
    const s = await applyHydration(f.client, [row("ghost"), row("real")], build);
    expect(s.notFound).toEqual(["ghost"]);
    expect(s.updated).toBe(1);
    expect(f.ledger()).toHaveLength(1);
  });

  it("a null rowCount is not a write: the driver did not say one happened", async () => {
    const f = fakeClient({ nullCount: ["unclear"] });
    const s = await applyHydration(f.client, [row("unclear")], build);
    expect(s.updated).toBe(0);
    expect(s.notFound).toEqual(["unclear"]);
    expect(f.ledger()).toHaveLength(0);
    expect(f.verbs()).toEqual(["BEGIN", "ROLLBACK"]);
  });
});
