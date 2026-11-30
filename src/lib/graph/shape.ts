// Pure graph-shaping logic. No DB access here, so it is fully unit-testable.

/** A print or online reference backing a hydrated entry. */
export type WikiReference = {
  kind: "book" | "web" | "primary" | "article";
  title: string;
  author?: string | null;
  year?: number | null;
  url?: string | null;
  note?: string | null;
};

/** A reviewed, licence-safe image attached to a hydrated entry. */
export type GalleryImage = {
  url: string;
  source_url: string;
  alt: string;
  caption?: string | null;
  license: string;
  attribution?: string | null;
  sha1?: string | null;
};

export type EntityRow = {
  id: number;
  slug: string;
  label: string;
  type: string;
  category: string;
  community: string | null;
  content_location: string | null;
  temporal_from: number | null;
  temporal_to: number | null;
  source: string | null;
  contributor_id: string | null;
  recorded_at: string;
  superseded_at: string | null;
  supersedes: number | null;
  origin_tag: string;
  status: string;
  media_url?: string | null;
  media_caption?: string | null;
  media_alt?: string | null;
  media_description?: string | null;
  media_tags?: string[] | null;
  media_rights?: string | null;
  media_license?: string | null;
  media_attribution?: string | null;
  media_state?: "unavailable" | "quarantined" | "approved" | null;
  summary?: string | null;
  references_json?: WikiReference[] | null;
  gallery?: GalleryImage[] | null;
  hydrated_at?: string | null;
};

export type EdgeRow = {
  id: number;
  src: number;
  dst: number;
  rel: string;
  confidence: number;
  source: string | null;
  superseded_at: string | null;
};

export type GraphNode = {
  id: number;
  slug: string;
  label: string;
  type: string;
  category: string;
  community: string | null;
  contentLocation: string | null;
  temporalFrom: number | null;
  source: string | null;
  contributorId: string | null;
  recordedAt: string;
  degree: number;
};
export type GraphEdge = { src: number; dst: number; rel: string; confidence: number };
export type GraphPayload = { nodes: GraphNode[]; edges: GraphEdge[] };

/** Current = not superseded (the live half of the bitemporal record). */
export function currentRows<T extends { superseded_at: string | null }>(rows: T[]): T[] {
  return rows.filter((r) => r.superseded_at === null);
}

/**
 * Build the graph payload the API and front end consume: current, published
 * entities and the current edges that connect two of them, with node degree.
 */
export function toGraphPayload(entities: EntityRow[], edges: EdgeRow[]): GraphPayload {
  const live = currentRows(entities).filter((e) => e.status === "published");
  const ids = new Set(live.map((e) => e.id));
  const liveEdges = currentRows(edges).filter((e) => ids.has(e.src) && ids.has(e.dst));

  const degree = new Map<number, number>();
  for (const e of liveEdges) {
    degree.set(e.src, (degree.get(e.src) ?? 0) + 1);
    degree.set(e.dst, (degree.get(e.dst) ?? 0) + 1);
  }

  return {
    nodes: live.map((e) => ({
      id: e.id,
      slug: e.slug,
      label: e.label,
      type: e.type,
      category: e.category,
      community: e.community,
      contentLocation: e.content_location,
      temporalFrom: e.temporal_from,
      source: e.source,
      contributorId: e.contributor_id,
      recordedAt: e.recorded_at,
      degree: degree.get(e.id) ?? 0,
    })),
    edges: liveEdges.map((e) => ({ src: e.src, dst: e.dst, rel: e.rel, confidence: e.confidence })),
  };
}

/**
 * The bitemporal "close-and-link" transition for a correction: close the old row
 * (set superseded_at) and link the new row to it (supersedes). Nothing is ever
 * overwritten — this only describes the two writes to perform.
 */
export function planCorrection(prevId: number, at: string): {
  closePrev: { id: number; superseded_at: string };
  linkNewTo: number;
} {
  return { closePrev: { id: prevId, superseded_at: at }, linkNewTo: prevId };
}
