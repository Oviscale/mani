// The guarded write itself, where a test can reach it.
//
// The first version of this guard was a read, a verdict and a `continue` inside
// each script's apply loop. An adversarial sweep then removed it ELEVEN different
// ways with all 1,318 unit tests green: `if (held && false)`, `if (false) continue`,
// a shadowing `const replace = true`, the held row looked up with the wrong
// parameter, the candidate passed in place of the held row, the import replaced by
// a stub. Every one of those survived because the tests pinned the SOURCE TEXT of
// the loop, and source text proves three strings appear in order - not that the
// block is reachable, not that the verdict is the real function's, and not what is
// passed to it.
//
// So the guard no longer sits beside the write. It performs the write. There is no
// `continue` left to delete, because skipping the guard means skipping the update,
// and a fake client in the tests sees exactly which statements were issued.
//
// This is the same lesson, and the same remedy, as src/lib/content/hydrate-apply.ts.

import { imageWriteVerdict, textWriteVerdict } from "./hydrate-overwrite.ts";

export type QueryResult = { rowCount: number | null; rows: Record<string, unknown>[] };
export type WriteClient = { query(sql: string, params?: unknown[]): Promise<QueryResult> };

export const HELD_TEXT_SQL =
  "select summary, references_json from entities where slug = $1 and superseded_at is null and status = 'published'";
export const HELD_MEDIA_SQL =
  "select media_url, media_state, gallery from entities where slug = $1 and superseded_at is null and status = 'published'";
export const ENTITY_ID_SQL = "select id from entities where slug = $1 and superseded_at is null";
export const LEDGER_SQL =
  "insert into decision_ledger (entity_id, action, reason, actor) values ($1, 'hydrated', $2, 'mani:hydrate')";
export const LEDGER_ACTOR = "mani:hydrate";

export const TEXT_SQL = `update entities set summary = $2, references_json = $3::jsonb, hydrated_at = now()
           where slug = $1 and superseded_at is null and status = 'published'`;
// ImageRow carries no intrinsic size, so on this path the size is ALWAYS
// unresolved. Leaving media_width/media_height unnamed kept the PREVIOUS image's
// pixels behind the new media_url, and `hydrate-image.ts --apply --replace` is
// exactly the command that changes the url on a row whose size was backfilled for
// the image that just went away. heroFit and CommonsImage then size the new
// photograph from the old one's dimensions. Both columns are therefore nulled if
// and only if the stored url differs from $2; the same image keeps whatever the
// backfill resolved. `entities.<col>` on the right of SET reads the old value.
// The same rule, for the same reason, is in src/lib/db/hydrate-statement.ts.
export const IMAGE_SQL = `update entities set
             media_url = $2, media_caption = $3, media_alt = $4, media_attribution = $5,
             media_license = $6, media_rights = $7, media_state = 'approved',
             gallery = $8::jsonb,
             media_width = case when entities.media_url is distinct from $2 then null else entities.media_width end,
             media_height = case when entities.media_url is distinct from $2 then null else entities.media_height end
           where slug = $1 and superseded_at is null and status = 'published'`;

/** What happened to one row. "left-alone" is a success, not a failure. */
export type Outcome = { outcome: "updated" | "left-alone" | "not-found"; reason: string | null };

const LEFT = (reason: string): Outcome => ({ outcome: "left-alone", reason });
const NOT_FOUND: Outcome = { outcome: "not-found", reason: null };

export type TextRow = { slug: string; summary: string; refs: readonly unknown[] };
export type ImageRow = {
  slug: string; url: string; caption: string; alt: string;
  // media_attribution is nullable in the schema, and validateManifest returns
  // null for a free licence that needs no attribution line. Narrowing it to string
  // here would have forced a caller to invent one.
  attribution: string | null; licence: string; gallery: unknown;
};

async function inTransaction(client: WriteClient, slug: string, sql: string, params: unknown[], reason: string): Promise<Outcome> {
  await client.query("BEGIN");
  try {
    const res = await client.query(sql, params);
    if (!res.rowCount) { await client.query("ROLLBACK"); return NOT_FOUND; }
    const idRes = await client.query(ENTITY_ID_SQL, [slug]);
    await client.query(LEDGER_SQL, [idRes.rows[0]?.id, reason]);
    await client.query("COMMIT");
    return { outcome: "updated", reason: null };
  } catch (err) { await client.query("ROLLBACK"); throw err; }
}

/**
 * Write a summary and its references, unless the row already holds better.
 *
 * The held row is read with the SAME client before the transaction opens, so a
 * refusal needs no rollback, and the verdict is taken on the values that read
 * returned - not on the candidate, which is what one of the surviving mutations
 * substituted.
 */
export async function writeTextRow(client: WriteClient, row: TextRow, opts: { replace?: boolean } = {}): Promise<Outcome> {
  const heldRes = await client.query(HELD_TEXT_SQL, [row.slug]);
  const held = heldRes.rows[0];
  if (held) {
    const verdict = textWriteVerdict(
      { summary: (held.summary ?? null) as string | null, references: held.references_json },
      { summary: row.summary, references: row.refs },
    );
    if (!verdict.write && !opts.replace) return LEFT(verdict.reason);
    if (!verdict.write) {
      return inTransaction(client, row.slug, TEXT_SQL, [row.slug, row.summary, JSON.stringify(row.refs)],
        `text REPLACED on --replace (${verdict.reason}): ${row.summary.length}c summary, ${row.refs.length} ref(s)`);
    }
  }
  return inTransaction(client, row.slug, TEXT_SQL, [row.slug, row.summary, JSON.stringify(row.refs)],
    `text hydrated: ${row.summary.length}c summary, ${row.refs.length} ref(s)`);
}

/** Write a lead image and its one-item gallery, unless the row already holds better. */
export async function writeImageRow(client: WriteClient, row: ImageRow, opts: { replace?: boolean } = {}): Promise<Outcome> {
  const heldRes = await client.query(HELD_MEDIA_SQL, [row.slug]);
  const held = heldRes.rows[0];
  let replaced: string | null = null;
  if (held) {
    const verdict = imageWriteVerdict(
      {
        media_url: (held.media_url ?? null) as string | null,
        media_state: (held.media_state ?? null) as string | null,
        gallery: held.gallery,
      },
      { url: row.url },
    );
    if (!verdict.write && !opts.replace) return LEFT(verdict.reason);
    if (!verdict.write) replaced = verdict.reason;
  }
  const params = [row.slug, row.url, row.caption, row.alt, row.attribution, row.licence, row.licence, JSON.stringify(row.gallery)];
  return inTransaction(client, row.slug, IMAGE_SQL, params,
    replaced
      ? `image REPLACED on --replace (${replaced}): ${row.licence}`
      : `image added: ${row.licence}`);
}
