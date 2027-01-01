// The correction write path, exercised.
//
// applyCorrectionWithClient takes a caller-supplied client for one stated reason,
// in its own docstring: "so the orchestration itself can be executed by a test
// instead of re-typed by one ... an adversarial review deleted the
// CLOSE_OLD_EDGES call, the rollback and the rowCount check in turn, and every one
// of 1256 tests still passed." The split was made for this test and the test was
// never written, so the three deletions that review found were still not pinned.
//
// Written after the code, so it has never been observed to fail. A mutation round
// over the same three deletions is what says whether it can:
// scripts/hydrate/mutate-correction-apply.mjs.
import { describe, expect, it } from "vitest";
import {
  applyCorrection,
  applyCorrectionWithClient,
  CorrectionError,
  STATEMENTS,
  type Correction,
  type CorrectionClient,
  type CorrectionPool,
} from "@/lib/db/correction-repo.ts";

type Call = { text: string; values: unknown[] };

const CURRENT = {
  id: 41,
  slug: "manchester-town-hall",
  label: "Manchester Town Hall",
  summary: "An old summary.",
  status: "published",
};

// `summary` is NOT correctable - CORRECTABLE_COLUMNS holds label, type, category,
// community, content_location, temporal_from, temporal_to and source - so these
// fixtures correct the label. A correction may not rewrite the prose.
const correction = (changes: Record<string, string>): Correction => ({
  slug: "manchester-town-hall",
  changes,
  reason: "The label was wrong",
  actor: "mani:editor:one",
}) as Correction;

/** Records every statement and answers each one the way Postgres would. */
function fakeClient(over: Partial<{
  current: Record<string, unknown> | undefined;
  closedRowCount: number;
  insertedId: unknown;
  repointedRowCount: number;
}> = {}) {
  const calls: Call[] = [];
  const answer = (text: string): { rows: unknown[]; rowCount: number } => {
    if (text === STATEMENTS.FIND_CURRENT) {
      const row = "current" in over ? over.current : CURRENT;
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }
    if (text === STATEMENTS.CLOSE_PREV) return { rows: [], rowCount: over.closedRowCount ?? 1 };
    if (text === STATEMENTS.REPOINT_EDGES) return { rows: [], rowCount: over.repointedRowCount ?? 3 };
    if (text === STATEMENTS.CLOSE_OLD_EDGES) return { rows: [], rowCount: 2 };
    if (text === STATEMENTS.LEDGER) return { rows: [], rowCount: 1 };
    if (text === "begin" || text === "commit" || text === "rollback") return { rows: [], rowCount: 0 };
    // Whatever is left is the generated insert.
    // `in`, not `??`: insertedId: null is the case under test, and `??` would fall
    // through to "42" and answer the happy path instead.
    return { rows: [{ id: "insertedId" in over ? over.insertedId : "42" }], rowCount: 1 };
  };
  const client: CorrectionClient = {
    async query<R extends Record<string, unknown> = Record<string, unknown>>(
      text: string,
      values: unknown[] = [],
    ) {
      calls.push({ text, values });
      const r = answer(text);
      return { rows: r.rows as R[], rowCount: r.rowCount };
    },
  };
  return { client, calls };
}

const names = (calls: Call[]) => calls.map((c) => {
  const hit = Object.entries(STATEMENTS).find(([, sql]) => sql === c.text);
  return hit ? hit[0] : "INSERT";
});

describe("a correction runs its statements in the order the schema requires", () => {
  it("closes the old version before inserting the new one", async () => {
    const { client, calls } = fakeClient();
    await applyCorrectionWithClient(client, correction({ label: "Manchester Town Hall, Albert Square" }));
    expect(names(calls)).toEqual([
      "FIND_CURRENT", "CLOSE_PREV", "INSERT", "REPOINT_EDGES", "CLOSE_OLD_EDGES", "LEDGER",
    ]);
  });

  it("closes the old edges, which an adversarial review once deleted unnoticed", async () => {
    const { client, calls } = fakeClient();
    await applyCorrectionWithClient(client, correction({ label: "Manchester Town Hall, Albert Square" }));
    expect(names(calls)).toContain("CLOSE_OLD_EDGES");
  });

  it("repoints the edges from the old id to the new one", async () => {
    const { client, calls } = fakeClient();
    await applyCorrectionWithClient(client, correction({ label: "Manchester Town Hall, Albert Square" }));
    const repoint = calls.find((c) => c.text === STATEMENTS.REPOINT_EDGES)!;
    expect(repoint.values).toEqual([41, 42]);
  });

  it("writes the ledger against the new version, with the reason and the actor", async () => {
    const { client, calls } = fakeClient();
    await applyCorrectionWithClient(client, correction({ label: "Manchester Town Hall, Albert Square" }));
    const ledger = calls.find((c) => c.text === STATEMENTS.LEDGER)!;
    expect(ledger.values).toEqual([42, "The label was wrong", "mani:editor:one"]);
  });

  it("reports both ids and how many edges moved", async () => {
    const { client } = fakeClient();
    const result = await applyCorrectionWithClient(client, correction({ label: "Manchester Town Hall, Albert Square" }));
    expect(result).toEqual({ previousId: 41, newId: 42, edgesRepointed: 3 });
  });
});

describe("a correction that cannot be trusted is refused before anything is written", () => {
  it("refuses a close that affected no row, and does not insert", async () => {
    const { client, calls } = fakeClient({ closedRowCount: 0 });
    await expect(applyCorrectionWithClient(client, correction({ label: "Manchester Town Hall, Albert Square" })))
      .rejects.toThrow(/closed by someone else/);
    expect(names(calls)).toEqual(["FIND_CURRENT", "CLOSE_PREV"]);
  });

  it("refuses a correction that restates what is already there", async () => {
    const { client, calls } = fakeClient();
    await expect(applyCorrectionWithClient(client, correction({ label: "Manchester Town Hall" })))
      .rejects.toThrow(/nothing to correct/);
    expect(names(calls)).toEqual(["FIND_CURRENT"]);
  });

  it("refuses when there is no current published entry", async () => {
    const { client, calls } = fakeClient({ current: undefined });
    await expect(applyCorrectionWithClient(client, correction({ label: "Manchester Town Hall, Albert Square" })))
      .rejects.toThrow(/no current published entry/);
    expect(names(calls)).toEqual(["FIND_CURRENT"]);
  });

  it("refuses a replacement that did not come back with an id", async () => {
    const { client } = fakeClient({ insertedId: null });
    await expect(applyCorrectionWithClient(client, correction({ label: "Manchester Town Hall, Albert Square" })))
      .rejects.toThrow(/was not inserted/);
  });

  it.each([
    ["reason", { reason: "  " }],
    ["actor", { actor: "" }],
  ])("refuses a correction with no %s, before any query", async (_what, over) => {
    const { client, calls } = fakeClient();
    await expect(applyCorrectionWithClient(
      client,
      { ...correction({ label: "Manchester Town Hall, Albert Square" }), ...over },
    )).rejects.toThrow(CorrectionError);
    expect(calls).toHaveLength(0);
  });
});

describe("the correction runs in one transaction", () => {
  const poolFor = (over: Parameters<typeof fakeClient>[0] = {}) => {
    const { client, calls } = fakeClient(over);
    let ended = 0;
    let released = 0;
    const pool: CorrectionPool = {
      connect: async () => ({ ...client, release: () => { released += 1; } }),
      end: async () => { ended += 1; },
    };
    return { pool, calls, counts: () => ({ ended, released }) };
  };

  it("commits on success, and never rolls back", async () => {
    const { pool, calls, counts } = poolFor();
    const result = await applyCorrection(correction({ label: "Manchester Town Hall, Albert Square" }), () => pool);
    expect(result.newId).toBe(42);
    const plain = calls.map((c) => c.text);
    expect(plain[0]).toBe("begin");
    expect(plain.at(-1)).toBe("commit");
    expect(plain).not.toContain("rollback");
    expect(counts()).toEqual({ ended: 1, released: 1 });
  });

  it("rolls back when the correction throws, which a review once deleted unnoticed", async () => {
    // CLOSE_PREV affecting no row is the real failure this protects: the old
    // version would otherwise stay closed with no successor, and every public read
    // filters on superseded_at is null, so the entry would vanish from the site.
    const { pool, calls, counts } = poolFor({ closedRowCount: 0 });
    await expect(applyCorrection(correction({ label: "Manchester Town Hall, Albert Square" }), () => pool))
      .rejects.toThrow(/closed by someone else/);
    const plain = calls.map((c) => c.text);
    expect(plain).toContain("rollback");
    expect(plain).not.toContain("commit");
    expect(counts()).toEqual({ ended: 1, released: 1 });
  });

  it("releases the client and ends the pool even when it fails", async () => {
    const { pool, counts } = poolFor({ current: undefined });
    await expect(applyCorrection(correction({ label: "Manchester Town Hall, Albert Square" }), () => pool))
      .rejects.toThrow(/no current published entry/);
    expect(counts()).toEqual({ ended: 1, released: 1 });
  });
});

describe("an id that is not an id", () => {
  it("refuses a current row whose id came back null", async () => {
    // Number(null) is 0 and Number.isSafeInteger(0) is true, so this passed the
    // guard and ran CLOSE_PREV against id 0.
    const { client, calls } = fakeClient({ current: { ...CURRENT, id: null } });
    await expect(applyCorrectionWithClient(client, correction({ label: "Manchester Town Hall, Albert Square" })))
      .rejects.toThrow(/no current published entry/);
    expect(names(calls)).toEqual(["FIND_CURRENT"]);
  });
});
