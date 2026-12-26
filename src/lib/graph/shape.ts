// Pure graph-shaping logic. No DB access here, so it is fully unit-testable.

import { evidenceTier, type EvidenceTier } from "@/lib/content/evidence-tier";

/**
 * A print or online reference backing a hydrated entry.
 *
 * `publisher` and `accessed` are what separate a citation from a bare link, and
 * are the two fields Grokipedia's own reference rows omit. `accessed` is the date
 * the page was actually read, YYYY-MM-DD, never a relative age.
 */
export type WikiReference = {
  kind: "book" | "web" | "primary" | "article";
  title: string;
  author?: string | null;
  year?: number | null;
  url?: string | null;
  note?: string | null;
  publisher?: string | null;
  accessed?: string | null;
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
  /** The typed infobox. Validated by parseFacts before it is rendered. */
  facts?: unknown;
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
  /** True if the entry has a usable evidence URL — a cited source or a reference link. */
  evidenced: boolean;
  /** 0 none, 1 one or two pages, 2 three or four, 3 five or more. */
  evidenceTier: EvidenceTier;
  /** The first usable http(s) evidence URL, for the "Source" row; null when none. */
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
export type GraphPayload = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** True when more rows exist than were returned. Never silently false. */
  truncated: boolean;
};

/** Current = not superseded (the live half of the bitemporal record). */
export function currentRows<T extends { superseded_at: string | null }>(rows: T[]): T[] {
  return rows.filter((r) => r.superseded_at === null);
}

/**
 * Build the graph payload the API and front end consume: current, published
 * entities and the current edges that connect two of them, with node degree.
 */
/**
 * `requested` is the row count the caller asked for. fetchGraph asks the
 * database for one more than that, so receiving requested + 1 rows proves at
 * least one more exists: the probe row is dropped and `truncated` is set.
 *
 * Without it the cap was silent. fetchGraph(limit = 5000) returned exactly 5000
 * rows and validation.ts refused any limit above 5000, so the 5,001st entry and
 * every edge touching it disappeared with no error and no flag.
 */
export function toGraphPayload(
  entities: EntityRow[],
  edges: EdgeRow[],
  options?: { requested: number },
): GraphPayload {
  const published = currentRows(entities).filter((e) => e.status === "published");
  const requested = options?.requested;
  const truncated = requested !== undefined && published.length > requested;
  const live = truncated ? published.slice(0, requested) : published;
  const ids = new Set(live.map((e) => e.id));
  const liveEdges = currentRows(edges).filter((e) => ids.has(e.src) && ids.has(e.dst));

  const degree = new Map<number, number>();
  for (const e of liveEdges) {
    degree.set(e.src, (degree.get(e.src) ?? 0) + 1);
    degree.set(e.dst, (degree.get(e.dst) ?? 0) + 1);
  }

  return {
    truncated,
    nodes: live.map((e) => {
      const refs = Array.isArray(e.references_json) ? e.references_json : [];
      const refUrls = refs.map((r) => (r && typeof r.url === "string" ? r.url : null));
      // Hydrated references come FIRST. The old order put e.source ahead of
      // them, so a wrong seed source could never be corrected by hydration -
      // and seed-caribbean.ts made that source a mandatory positional field.
      const sourceUrl = firstHttpUrl([...refUrls, e.source]);
      const tier = evidenceTier({ pages: [...refUrls, e.source] });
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
        evidenced: tier > 0,
        evidenceTier: tier,
        sourceUrl,
      };
    }),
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
