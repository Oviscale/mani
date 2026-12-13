// Layer 3 of the hydration plan: grow Mani's connection graph from the links
// inside the wiki pages an entry already cites.
//
// Pure. The script that calls it does the network and file I/O; everything that
// decides what becomes an edge is here, so it is unit-testable.
//
// Two rules this module exists to keep:
//   1. A link only becomes a proposal if its target is ALREADY an entity in Mani.
//      Harvesting must never invent subjects.
//   2. A proposal carries the page the link was read from and a confidence below
//      1.0, so nothing harvested reads as reviewed until a human reviews it.

export type HarvestEntity = { id: number; slug: string; label: string };

export type ProposedEdge = {
  src_slug: string;
  dst_slug: string;
  rel: string;
  confidence: number;
  source: string;
};

/** Wikipedia namespaces that are machinery, not subjects. */
const NAMESPACES = /^(category|template|file|image|help|talk|portal|wikipedia|module|draft|mediawiki|special|book):/i;

/** The relation a harvested link gets until a reviewer names a better one. */
export const HARVEST_REL = "linked from source";

/** Harvested links are proposals, never facts. */
export const HARVEST_CONFIDENCE = 0.5;

export function normaliseWikiTitle(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/_/g, " ")
    .replace(/\s*\([^)]*\)\s*$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function safeHttpUrl(value: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Keep only the links whose target already exists as a Mani entity, once each,
 * in the order they first appeared.
 */
export function matchWikiLinks(links: readonly string[], entities: readonly HarvestEntity[]): HarvestEntity[] {
  const byTitle = new Map<string, HarvestEntity>();
  for (const entity of entities) {
    const key = normaliseWikiTitle(entity.label);
    if (key && !byTitle.has(key)) byTitle.set(key, entity);
  }
  const out: HarvestEntity[] = [];
  const seen = new Set<string>();
  for (const link of links) {
    if (typeof link !== "string" || NAMESPACES.test(link.trim())) continue;
    const key = normaliseWikiTitle(link);
    if (!key || seen.has(key)) continue;
    const hit = byTitle.get(key);
    if (!hit) continue;
    seen.add(key);
    out.push(hit);
  }
  return out;
}

/**
 * Turn matched links into edge proposals from `srcSlug`. Returns an empty list
 * rather than a partial one if the source entity or the source page is not
 * trustworthy, so a bad call cannot write unprovenanced edges.
 */
export function proposeEdges(
  srcSlug: string,
  links: readonly string[],
  entities: readonly HarvestEntity[],
  sourcePage: string,
): ProposedEdge[] {
  const source = safeHttpUrl(sourcePage);
  if (!source) return [];
  if (!entities.some((e) => e.slug === srcSlug)) return [];
  return matchWikiLinks(links, entities)
    .filter((target) => target.slug !== srcSlug)
    .map((target) => ({
      src_slug: srcSlug,
      dst_slug: target.slug,
      rel: HARVEST_REL,
      confidence: HARVEST_CONFIDENCE,
      source,
    }));
}
