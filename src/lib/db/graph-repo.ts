import { query } from "./client";
import { containsPattern, LIKE_ESCAPE_SQL } from "./like.ts";
import { toGraphPayload, type EntityRow, type EdgeRow, type GraphPayload } from "@/lib/graph/shape";

// Cast bigint ids to int so the driver returns numbers (our scale is well within int4).
const ENTITY_COLS =
  "id::int as id, slug, label, type, category, community, content_location, temporal_from, temporal_to, source, contributor_id, recorded_at, superseded_at, supersedes::int as supersedes, origin_tag, status, media_url, media_caption, media_alt, media_description, media_tags, media_rights, media_license, media_attribution, media_state, references_json";

/**
 * The current, published graph: nodes plus the typed edges between them.
 *
 * One more row than `limit` is requested, so a full page can be distinguished
 * from a truncated one and reported rather than returned silently.
 */
export async function fetchGraph(limit = 5000, search?: string): Promise<GraphPayload> {
  const term = search?.trim() || null;
  // The term was glued to its wildcards inside the statement, where no escaping
  // could reach it: /api/graph?q=%25 returned every published node. The pattern
  // is built in the parameter now, and each ILIKE declares its escape character.
  const q = term === null ? null : containsPattern(term);
  const entities = await query<EntityRow>(
    `select ${ENTITY_COLS} from entities
       where superseded_at is null and status = 'published'
         and ($2::text is null or label ilike $2 ${LIKE_ESCAPE_SQL} or category ilike $2 ${LIKE_ESCAPE_SQL} or type ilike $2 ${LIKE_ESCAPE_SQL})
       order by id limit $1`,
    // limit + 1: the probe row that tells truncation from a full page.
    [limit + 1, q],
  );
  if (entities.length === 0) return { nodes: [], edges: [], truncated: false };
  const ids = entities.map((e) => e.id);
  const edges = await query<EdgeRow>(
    `select id::int as id, src::int as src, dst::int as dst, rel, confidence, source, superseded_at
       from edges where superseded_at is null and src = any($1::int[]) and dst = any($1::int[])`,
    [ids],
  );
  return toGraphPayload(entities, edges, { requested: limit });
}
