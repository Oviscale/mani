// Pure graph-shaping logic. No DB access here, so it is fully unit-testable.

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
  degree: number;
  /** True if the entry has a usable evidence URL — a cited source or a reference link. */
  evidenced: boolean;
  /** The first usable https(s) evidence URL, for the "Source" row; null when none. */
  sourceUrl: string | null;
};
export type GraphEdge = { src: number; dst: number; rel: string; confidence: number };

/** First candidate that parses as a credential-free http(s) URL; null if none do. */
export function firstHttpUrl(candidates: (string | null | undefined)[]): string | null {
  for (const c of candidates) {
    if (!c) continue;
    try {
      const u = new URL(c);
      if ((u.protocol === "http:" || u.protocol === "https:") && !u.username && !u.password) return u.toString();
    } catch {
      /* not a URL; skip */
    }
  }
  return null;
}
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
<<<<<<< Updated upstream
    nodes: live.map((e) => ({
      id: e.id,
      slug: e.slug,
      label: e.label,
      type: e.type,
      category: e.category,
      community: e.community,
      degree: degree.get(e.id) ?? 0,
    })),
=======
    nodes: live.map((e) => {
      const refs = Array.isArray(e.references_json) ? e.references_json : [];
      const refUrls = refs.map((r) => (r && typeof r.url === "string" ? r.url : null));
      const sourceUrl = firstHttpUrl([e.source, ...refUrls]);
      return {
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
        evidenced: sourceUrl != null,
        sourceUrl,
      };
    }),
>>>>>>> Stashed changes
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
