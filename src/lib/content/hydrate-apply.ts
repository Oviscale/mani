// Relative, with the extension, because `scripts/hydrate.ts` runs this under
// plain node: the `@/*` alias is a tsconfig path that only survives for
// type-only imports, which are stripped before node ever resolves them.
import { selectWritable } from "./hydrate-gate.ts";

/** The minimum of a pg/Neon client this module uses, so a test can supply a fake. */
export type ApplyClient = {
  query(sql: string, params?: unknown[]): Promise<{ rowCount: number | null; rows: { id?: unknown }[] }>;
};

export type BuiltWrite = {
  statement: { sql: string; params: unknown[] };
  ledgerReason: string;
  hasImage: boolean;
};

/**
 * A checked entry, in the shape the planning loop already produced it.
 *
 * `applyHydration` takes these VERBATIM rather than a mapped copy. An earlier
 * version asked the caller for `{ slug, problems, build }`, which moved the
 * unguarded line rather than removing it: the script wrote
 * `problems: c.problems`, and changing that to `problems: []` made every entry
 * writable with the whole suite green. The caller cannot now restate a verdict,
 * because it never restates anything.
 */
export type CheckedEntry = {
  entry: { slug: string };
  problems: readonly string[];
};

export type ApplySummary = {
  updated: number;
  notFound: string[];
  skipped: string[];
  withImage: number;
};

/** Where the ledger row's fixed fields live, so a test can pin them. */
// Hydration enriches an entry in place; it does not close-and-link it. Until
// 29 Dec 2026 it wrote 'corrected', which made 753 ledger rows indistinguishable
// from a real correction. 'corrected' now means only what src/lib/db/correction-repo.ts
// does; migrations/008 admits 'hydrated' to the ledger vocabulary.
export const LEDGER_ACTION = "hydrated";
export const LEDGER_ACTOR = "mani:hydrate";
export const LEDGER_SQL = "insert into decision_ledger (entity_id, action, reason, actor) values ($1, $2, $3, $4)";
export const ENTITY_ID_SQL = "select id from entities where slug = $1 and superseded_at is null";

/**
 * Writes the entries the gate allows, and only those.
 *
 * `build` is called ONLY for an entry that passed the gate, so a blocked entry
 * never has a statement constructed for it.
 */
export async function applyHydration<T extends CheckedEntry>(
  client: ApplyClient,
  checked: readonly T[],
  build: (row: T) => BuiltWrite,
): Promise<ApplySummary> {
  const summary: ApplySummary = { updated: 0, notFound: [], skipped: [], withImage: 0 };
  const { writable, skipped } = selectWritable(checked);
  summary.skipped.push(...skipped.map((r) => r.entry.slug));

  for (const row of writable) {
    const slug = row.entry.slug;
    const { statement, ledgerReason, hasImage } = build(row);
    await client.query("BEGIN");
    try {
      const res = await client.query(statement.sql, statement.params);
      // A null rowCount means the driver did not report one. Treating it as a
      // successful write would ledger a row that may not exist, so it counts as
      // not found — the honest reading of "I cannot tell".
      if (res.rowCount === null || res.rowCount === 0) {
        await client.query("ROLLBACK");
        summary.notFound.push(slug);
        continue;
      }
      const idRes = await client.query(ENTITY_ID_SQL, [slug]);
      const entityId = idRes.rows[0]?.id;
      // Without an id the ledger row cannot be attributed to the entity, and the
      // append-only ledger is the only record that this write happened.
      if (entityId === undefined || entityId === null) {
        await client.query("ROLLBACK");
        summary.notFound.push(slug);
        continue;
      }
      await client.query(LEDGER_SQL, [entityId, LEDGER_ACTION, ledgerReason, LEDGER_ACTOR]);
      await client.query("COMMIT");
      summary.updated += 1;
      if (hasImage) summary.withImage += 1;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  }
  return summary;
}
