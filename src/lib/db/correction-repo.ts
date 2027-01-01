// The spec's close-and-link correction, as one operation.
//
// spec/SPECIFICATION.md section 7: "A correction closes the old version and links
// the new one to it - nothing is overwritten."
//
// migrations/008 makes that representable and forbids an in-place change to a core
// fact. This file is what replaces it. Without it, 008 would drop the global unique
// on slug and leave a hand-written close-then-insert as the only way to correct
// anything - and an adversarial review measured what that costs. Correcting the
// busiest hub by hand took the published edge count from 273 to 189, left the new
// version with no relations, no summary, no gallery and a null `community` (which
// drives the graph layout), and left the old row holding the whole ledger trail.
//
// So three things happen together, in one transaction:
//   1. the current version is closed,
//   2. a new version is inserted carrying every content column forward, with the
//      caller's changes applied,
//   3. every live edge touching the old version is re-pointed at the new one -
//      new rows inserted, old rows closed, because edges are versioned too.

import { directPool } from "./client.ts";

/**
 * Columns a new version inherits from the one it corrects.
 *
 * Written out, because `insert into entities select *` cannot let `id` default and
 * must not copy `superseded_at`. tests/unit/correction-columns.test.ts reads the
 * entity columns out of migrations/*.sql and fails if one is missing here: a column
 * added by a later migration and not added to this list would be silently dropped
 * from every corrected entry, which is exactly the defect this file exists to stop.
 */
export const CARRIED_COLUMNS = [
  "slug",
  "label",
  "type",
  "category",
  "community",
  "content_location",
  "temporal_from",
  "temporal_to",
  "source",
  "contributor_id",
  "origin_tag",
  "status",
  "moderation_reason",
  "moderation_actor",
  "moderated_at",
  "appeal_used_at",
  "media_url",
  "media_caption",
  "media_alt",
  "media_description",
  "media_tags",
  "media_rights",
  "media_license",
  "media_attribution",
  "media_state",
  "media_width",
  "media_height",
  "summary",
  "references_json",
  "gallery",
  "hydrated_at",
  "facts",
] as const;

export type CarriedColumn = (typeof CARRIED_COLUMNS)[number];

/**
 * Columns a correction may change, with the type each parameter is cast to.
 *
 * The cast is not decoration: an untyped parameter in the select list of an
 * `insert ... select` resolves to text, and `temporal_from`/`temporal_to` are int.
 */
export const CORRECTABLE_COLUMNS: Readonly<Record<string, "text" | "int">> = {
  label: "text",
  type: "text",
  category: "text",
  community: "text",
  content_location: "text",
  temporal_from: "int",
  temporal_to: "int",
  source: "text",
};

export type CorrectableColumn = keyof typeof CORRECTABLE_COLUMNS;

export type Correction = {
  /** The slug whose current version is being corrected. The slug itself never changes. */
  slug: string;
  changes: Record<string, string | number | null>;
  reason: string;
  actor: string;
};

export class CorrectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CorrectionError";
  }
}

/**
 * The INSERT that creates the new version. Pure, so the column arithmetic can be
 * tested without a database.
 *
 * `recorded_at` is left to its default and `superseded_at` to null, which is what
 * makes the new row a new belief rather than a rewritten one. `supersedes` is bound
 * to the previous id, which is the link half of close-and-link.
 */
export function buildCorrectionInsert(
  correction: Correction,
  prevId: number,
): { text: string; values: unknown[] } {
  const changed = Object.keys(correction.changes);
  if (changed.length === 0) throw new CorrectionError("a correction must change something");
  for (const column of changed) {
    if (!Object.prototype.hasOwnProperty.call(CORRECTABLE_COLUMNS, column)) {
      throw new CorrectionError(`${column} is not correctable; a correction may not change it`);
    }
  }

  // $1 is the previous id; the caller's values follow in column order.
  const values: unknown[] = [prevId];
  const selected = CARRIED_COLUMNS.map((column) => {
    if (!changed.includes(column)) return `prev.${column}`;
    values.push(correction.changes[column]);
    return `$${values.length}::${CORRECTABLE_COLUMNS[column]}`;
  });

  const text = `insert into entities (${CARRIED_COLUMNS.join(", ")}, supersedes)
     select ${selected.join(", ")}, prev.id
       from entities prev
      where prev.id = $1
  returning id`;
  return { text, values };
}

/**
 * The current version, locked, with the values a correction is allowed to change.
 *
 * `status = 'published'` is a guard, not decoration. A PENDING submission is
 * moderated, not corrected, and correcting one was measured to lose the moderator's
 * view of it: src/lib/db/moderation-repo.ts computes `injectionFlagged` from a
 * `submitted` ledger row joined on `entity_id`, so a corrected pending entry arrives
 * in the queue with the prompt-injection flag cleared. No reader walks `supersedes`,
 * and this is not the place to make them.
 */
const FIND_CURRENT = `select id, ${Object.keys(CORRECTABLE_COLUMNS).join(", ")}
     from entities
    where slug = $1 and superseded_at is null and status = 'published'
      for update`;

const CLOSE_PREV = `update entities set superseded_at = now()
   where id = $1 and superseded_at is null`;

/** A new edge row pointing at the new version, for every live edge touching the old. */
const REPOINT_EDGES = `insert into edges (src, dst, rel, confidence, source)
   select case when src = $1 then $2 else src end,
          case when dst = $1 then $2 else dst end,
          rel, confidence, source
     from edges
    where superseded_at is null and (src = $1 or dst = $1)`;

const CLOSE_OLD_EDGES = `update edges set superseded_at = now()
   where superseded_at is null and (src = $1 or dst = $1)`;

const LEDGER = `insert into decision_ledger (entity_id, action, reason, actor)
   values ($1, 'corrected', $2, $3)`;

export const STATEMENTS = { FIND_CURRENT, CLOSE_PREV, REPOINT_EDGES, CLOSE_OLD_EDGES, LEDGER };

export type CorrectionResult = { previousId: number; newId: number; edgesRepointed: number };

/**
 * Only what this module uses, so a test can supply it without a database.
 * Narrower than Pick<PoolClient, "query"> on purpose: pg's `query` is a set of
 * overloads that also accept a QueryConfig and a Submittable, and a recording fake
 * satisfies none of them - which is how the write path stayed untestable.
 */
export type CorrectionClient = {
  query: <R extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    values?: unknown[],
  ) => Promise<{ rows: R[]; rowCount: number | null }>;
  release?: () => void;
};

export type CorrectionPool = {
  connect: () => Promise<CorrectionClient>;
  end: () => Promise<void>;
};

/**
 * Closes the current version of `slug` and inserts its replacement, carrying the
 * content and the relations across. Runs on a caller-supplied client, inside a
 * transaction the caller owns, so the orchestration itself can be executed by a test
 * instead of re-typed by one - which is how moderation-repo.ts is split, and for the
 * same reason: an adversarial review deleted the CLOSE_OLD_EDGES call, the rollback
 * and the rowCount check in turn, and every one of 1256 tests still passed.
 */
export async function applyCorrectionWithClient(
  client: CorrectionClient,
  correction: Correction,
): Promise<CorrectionResult> {
  if (!correction.reason?.trim()) throw new CorrectionError("a correction must record a reason");
  if (!correction.actor?.trim()) throw new CorrectionError("a correction must record an actor");

  const found = await client.query<Record<string, unknown>>(FIND_CURRENT, [correction.slug]);
  const current = found.rows[0];
  // `> 0`, not merely a safe integer: Number(null) is 0 and Number.isSafeInteger(0)
  // is true, so a row whose id came back null passed this guard, and the correction
  // then ran CLOSE_PREV against id 0 and reported "entry 0 was closed by someone
  // else" - a misleading message for a row that was never identified. No entity has
  // id 0.
  const previousId = Number(current?.id);
  if (!Number.isSafeInteger(previousId) || previousId <= 0) {
    throw new CorrectionError(`no current published entry for slug ${correction.slug}`);
  }

  // Keys, not values, is not enough: a "correction" that restates what is already
  // there was accepted, and minted a duplicate version with a ledger row saying it
  // had corrected something.
  const changed = Object.keys(correction.changes);
  const real = changed.filter((c) => String(current?.[c] ?? "") !== String(correction.changes[c] ?? ""));
  if (real.length === 0) {
    throw new CorrectionError(`${correction.slug} already holds those values; nothing to correct`);
  }

  // Close FIRST: the partial unique index on slug admits the new row only once the
  // old one is closed.
  const closed = await client.query(CLOSE_PREV, [previousId]);
  if (closed.rowCount !== 1) throw new CorrectionError(`entry ${previousId} was closed by someone else`);

  const insert = buildCorrectionInsert(correction, previousId);
  const inserted = await client.query<{ id: string }>(insert.text, insert.values);
  // Same trap, and worse here: with id null this read 0, the guard passed, and the
  // ledger was written against version 0 while the function returned success.
  const newId = Number(inserted.rows[0]?.id);
  if (!Number.isSafeInteger(newId) || newId <= 0) {
    throw new CorrectionError("the replacement version was not inserted");
  }

  const repointed = await client.query(REPOINT_EDGES, [previousId, newId]);
  await client.query(CLOSE_OLD_EDGES, [previousId]);
  await client.query(LEDGER, [newId, correction.reason, correction.actor]);

  return { previousId, newId, edgesRepointed: repointed.rowCount ?? 0 };
}

/**
 * One transaction, because a correction that closed a row and then failed would
 * leave the slug with no current version at all - and every public read filters on
 * `superseded_at is null`, so the entry would vanish from the site. Migration 008's
 * deferred `entities_close_needs_successor` refuses that at commit as well.
 *
 * Two corrections of the same slug race safely: the loser's FIND_CURRENT blocks on
 * the winner's lock, then finds the row closed and reports it. Two corrections of
 * different entries that share an edge can deadlock; Postgres kills one and nothing
 * is half-written. There is no retry here - a correction is a deliberate act and a
 * caller should see the failure rather than have it replayed.
 */
export async function applyCorrection(
  correction: Correction,
  // Injectable for the same reason the client is: an adversarial review deleted
  // the rollback below and all 1256 tests passed, because nothing could reach this
  // function without a live database. A test supplies a recording pool instead.
  makePool: () => CorrectionPool = directPool,
): Promise<CorrectionResult> {
  const pool = makePool();
  let client: CorrectionClient | undefined;
  try {
    client = await pool.connect();
    await client.query("begin");
    const result = await applyCorrectionWithClient(client, correction);
    await client.query("commit");
    return result;
  } catch (error) {
    await client?.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client?.release?.();
    // Guarded: an unguarded end() after a successful COMMIT surfaces as a failure of
    // a correction that in fact landed, and a retry then mints a second version.
    await pool.end().catch(() => undefined);
  }
}
