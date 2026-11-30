import { query } from "./client";
import type { EntityRow } from "@/lib/graph/shape";

const ENTITY_COLS =
  "id::int as id, slug, label, type, category, community, content_location, temporal_from, temporal_to, source, contributor_id, recorded_at, superseded_at, supersedes::int as supersedes, origin_tag, status, media_url, media_caption, media_alt, media_description, media_tags, media_rights, media_license, media_attribution, media_state, summary, references_json, gallery, hydrated_at";

export type ContentRelation = { label: string; slug: string; rel: string };
export type ContentPage = { rows: EntityRow[]; total: number };

export async function fetchPublishedEntity(slug: string): Promise<EntityRow | null> {
  const rows = await query<EntityRow>(
    `select ${ENTITY_COLS} from entities
       where slug = $1 and superseded_at is null and status = 'published'
       limit 1`,
    [slug],
  );
  return rows[0] ?? null;
}

export async function fetchEntityRelations(id: number): Promise<ContentRelation[]> {
  return query<ContentRelation>(
    `select e.label, e.slug, x.rel
       from edges x
       join entities e on e.id = case when x.src = $1 then x.dst else x.src end
      where (x.src = $1 or x.dst = $1)
        and x.superseded_at is null and e.superseded_at is null and e.status = 'published'
      order by e.label`,
    [id],
  );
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
  return { rows, total: count[0]?.count ?? 0 };
}

export async function searchPublishedEntities(term: string, limit: number): Promise<EntityRow[]> {
  const pattern = `%${term}%`;
  return query<EntityRow>(
    `select ${ENTITY_COLS} from entities
       where superseded_at is null and status = 'published'
         and (label ilike $1 or category ilike $1 or source ilike $1)
       order by label, id limit $2`,
     [pattern, limit],
  );
}

export async function fetchPublishedSlugs(): Promise<Pick<EntityRow, "slug" | "recorded_at">[]> {
  return query<Pick<EntityRow, "slug" | "recorded_at">>(
    `select slug, recorded_at from entities
       where superseded_at is null and status = 'published'
       order by slug`,
  );
}
