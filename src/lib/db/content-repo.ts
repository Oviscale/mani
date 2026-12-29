import { query, type Row } from "./client.ts";
import type { EntityRow } from "@/lib/graph/shape";

const BASE_ENTITY_COLS =
  "id::int as id, slug, label, type, category, community, content_location, temporal_from, temporal_to, source, contributor_id, recorded_at, superseded_at, supersedes::int as supersedes, origin_tag, status, media_url, media_caption, media_alt, media_description, media_tags, media_rights, media_license, media_attribution, media_state, summary, references_json, gallery, hydrated_at";

/**
 * Whether migration 007 (entities.facts) has been applied to the database this
 * build talks to.
 *
 * Selecting a column that does not exist makes Postgres reject the whole query,
 * so every node page would 500 if the code shipped ahead of the migration. The
 * typed infobox therefore stays unselected until 007 is applied; `parseFacts`
 * returns an empty list for an absent value, so the page renders exactly as it
 * did before, with no infobox rows and no error.
 *
 * Flip this to true in the same change that records 007 as applied. The paired
 * tests in tests/unit/content-repo-shape.test.ts cover both states.
 *
 * Applied to production on 14 December 2026 at 13:50 GMT and verified: the
 * column is jsonb and nullable, both CHECK constraints and the partial index are
 * present, and a control UPDATE writing a JSON object was refused by
 * entities_facts_arr_chk (rolled back), so the constraint is enforcing rather
 * than merely declared.
 */
export const FACTS_COLUMN_AVAILABLE = true;

export const ENTITY_COLS = FACTS_COLUMN_AVAILABLE
  ? BASE_ENTITY_COLS.replace(", hydrated_at", ", facts, hydrated_at")
  : BASE_ENTITY_COLS;

/**
 * A relation as the node page needs it: the far entity, plus the edge's own
 * direction, confidence and source. Collapsing src/dst without keeping the
 * direction made every inbound relation render as outbound.
 */
export type ContentRelation = {
  label: string;
  slug: string;
  rel: string;
  direction: "out" | "in";
  confidence: number;
  edge_source: string | null;
};
export type ContentPage = { rows: EntityRow[]; total: number };

export const RELATIONS_SQL = `select e.label, e.slug, x.rel,
          case when x.src = $1 then 'out' else 'in' end as direction,
          x.confidence,
          x.source as edge_source
       from edges x
       join entities e on e.id = case when x.src = $1 then x.dst else x.src end
      where (x.src = $1 or x.dst = $1)
        and x.superseded_at is null and e.superseded_at is null and e.status = 'published'
      order by e.label`;

/** The timestamptz columns an entity query can return. */
const TIMESTAMP_COLS = ["recorded_at", "superseded_at", "hydrated_at"] as const;

/**
 * An ISO 8601 string for a timestamp as the driver hands it over.
 *
 * The Neon driver's default type parsers return timestamptz as a Date, not the
 * string EntityRow declares. A Date reaching a `dateTime` attribute renders as
 * "Sun Dec 13 2026 21:00:00 GMT+0000 (...)", which is not a valid datetime. So
 * the value is normalised here, once, where rows enter the application.
 */
export function isoTimestamp(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  return typeof value === "string" ? value : null;
}

/** Normalise the timestamp columns a row actually carries; every other key is untouched. */
export function normaliseTimestamps<T extends Row>(row: T): T {
  const out: Row = { ...row };
  for (const col of TIMESTAMP_COLS) {
    if (col in out) out[col] = isoTimestamp(out[col]);
  }
  return out as T;
}

/** The arrow a relation is drawn with. Never guess: an unknown direction is neutral. */
export function relationArrow(relation: Pick<ContentRelation, "direction">): string {
  if (relation.direction === "out") return "→";
  if (relation.direction === "in") return "←";
  return "—";
}

export async function fetchPublishedEntity(slug: string): Promise<EntityRow | null> {
  const rows = await query<EntityRow>(
    `select ${ENTITY_COLS} from entities
       where slug = $1 and superseded_at is null and status = 'published'
       limit 1`,
    [slug],
  );
  return rows[0] ? normaliseTimestamps(rows[0]) : null;
}

export async function fetchEntityRelations(id: number): Promise<ContentRelation[]> {
  return query<ContentRelation>(RELATIONS_SQL, [id]);
}

export async function fetchCategoryPage(category: string, limit: number, offset: number): Promise<ContentPage> {
  const [rows, count] = await Promise.all([
    query<EntityRow>(
      `select ${ENTITY_COLS} from entities
         where category = $1 and superseded_at is null and status = 'published'
         order by label, id limit $2 offset $3`,
      [category, limit, offset],
    ),
    query<{ count: number }>(
      `select count(*)::int as count from entities
         where category = $1 and superseded_at is null and status = 'published'`,
      [category],
    ),
  ]);
  return { rows: rows.map(normaliseTimestamps), total: count[0]?.count ?? 0 };
}

// ILIKE reads % as "any run of characters" and _ as "any single character", so a
// term the user typed decides what the pattern means: "100%" matched every
// published entity and "a_b" matched any three characters. The backslash is
// escaped FIRST, otherwise escaping % would leave the backslash it added free to
// be read as the escape of a wildcard the user supplied.
function escapeLikeTerm(term: string): string {
  return term.replace(/\\/g, "\\\\").replace(/[%_]/g, (char) => `\\${char}`);
}

export async function searchPublishedEntities(term: string, limit: number): Promise<EntityRow[]> {
  const pattern = `%${escapeLikeTerm(term)}%`;
  const rows = await query<EntityRow>(
    `select ${ENTITY_COLS} from entities
       where superseded_at is null and status = 'published'
         and (label ilike $1 escape '\\' or category ilike $1 escape '\\' or source ilike $1 escape '\\')
       order by label, id limit $2`,
     [pattern, limit],
  );
  return rows.map(normaliseTimestamps);
}

export async function fetchPublishedSlugs(): Promise<Pick<EntityRow, "slug" | "recorded_at">[]> {
  const rows = await query<Pick<EntityRow, "slug" | "recorded_at">>(
    `select slug, recorded_at from entities
       where superseded_at is null and status = 'published'
       order by slug`,
  );
  return rows.map(normaliseTimestamps);
}
