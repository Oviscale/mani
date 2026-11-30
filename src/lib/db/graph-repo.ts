import { query } from "./client";
import { toGraphPayload, type EntityRow, type EdgeRow, type GraphPayload } from "@/lib/graph/shape";

// Cast bigint ids to int so the driver returns numbers (our scale is well within int4).
const ENTITY_COLS =
<<<<<<< Updated upstream
  "id::int as id, slug, label, type, category, community, content_location, temporal_from, temporal_to, source, contributor_id, recorded_at, superseded_at, supersedes::int as supersedes, origin_tag, status";
=======
  "id::int as id, slug, label, type, category, community, content_location, temporal_from, temporal_to, source, contributor_id, recorded_at, superseded_at, supersedes::int as supersedes, origin_tag, status, media_url, media_caption, media_alt, media_description, media_tags, media_rights, media_license, media_attribution, media_state, references_json";
>>>>>>> Stashed changes

/** The current, published graph: nodes + the typed edges between them. */
export async function fetchGraph(limit = 5000): Promise<GraphPayload> {
  const entities = await query<EntityRow>(
    `select ${ENTITY_COLS} from entities where superseded_at is null and status = 'published' order by id limit $1`,
    [limit],
  );
  if (entities.length === 0) return { nodes: [], edges: [] };
  const ids = entities.map((e) => e.id);
  const edges = await query<EdgeRow>(
    `select id::int as id, src::int as src, dst::int as dst, rel, confidence, source, superseded_at
       from edges where superseded_at is null and src = any($1::int[]) and dst = any($1::int[])`,
    [ids],
  );
  return toGraphPayload(entities, edges);
}
