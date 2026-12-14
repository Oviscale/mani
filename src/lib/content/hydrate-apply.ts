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

/** One checked entry. `build` is called ONLY for entries the gate lets through,
 *  so a blocked entry never even has a statement constructed for it. */
export type ApplyRow = {
  slug: string;
  problems: readonly string[];
  build: () => BuiltWrite;
};

export type ApplySummary = {
  updated: number;
  notFound: string[];
  skipped: string[];
  withImage: number;
};

/**
 * Writes the entries the gate allows, and only those.
 *
 * This loop lives here rather than in `scripts/hydrate.ts` for one reason: in the
 * script it was unreachable by any test, so `for (… of writable)` could be changed
 * to `for (… of checked)` — writing every blocked entry — with the whole suite
 * still green. An adversarial review found exactly that mutation surviving 784
 * tests. Moving the loop behind a client interface makes the wiring itself
 * testable, so the gate is now guarded by assertions about which slugs reach the
 * database rather than by reading the code.
 */
export async function applyHydration(client: ApplyClient, rows: readonly ApplyRow[]): Promise<ApplySummary> {
  const summary: ApplySummary = { updated: 0, notFound: [], skipped: [], withImage: 0 };
  const { writable, skipped } = selectWritable(rows);
  summary.skipped.push(...skipped.map((r) => r.slug));

  for (const row of writable) {
    const { statement, ledgerReason, hasImage } = row.build();
    await client.query("BEGIN");
    try {
      const res = await client.query(statement.sql, statement.params);
      if (res.rowCount === 0) {
        await client.query("ROLLBACK");
        summary.notFound.push(row.slug);
        continue;
      }
      const idRes = await client.query("select id from entities where slug = $1 and superseded_at is null", [row.slug]);
      const entityId = idRes.rows[0]?.id;
      await client.query(
        "insert into decision_ledger (entity_id, action, reason, actor) values ($1, 'corrected', $2, 'mani:hydrate')",
        [entityId, ledgerReason],
      );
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
