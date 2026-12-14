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
//   3. A link whose title carries a trailing "(disambiguator)" names ONE subject
//      of several that share the name. It is matched only when the disambiguator
//      is established as compatible with the target entity's type; otherwise the
//      link is dropped. "Victoria (queen)" is not the railway station.

export type HarvestEntity = { id: number; slug: string; label: string; type?: string | null };

export type ProposedEdge = {
  src_slug: string;
  dst_slug: string;
  rel: string;
  confidence: number;
  source: string;
};

/** Wikipedia namespaces that are machinery, not subjects. */
const NAMESPACES = /^(category|template|file|image|help|talk|portal|wikipedia|module|draft|mediawiki|special|book):/i;

/**
 * A link whose target entity exists but whose disambiguator the vocabulary
 * could not place, so the edge was not proposed. Recorded, never acted on.
 */
export type DroppedLink = {
  /** The wiki title as it appeared, disambiguator included. */
  link: string;
  /** The trailing parenthetical, lower-cased and punctuation-stripped. */
  disambiguator: string;
  /** The Mani entity the link resolved to before the type test refused it. */
  slug: string;
  /** That entity's type, which is what the disambiguator was tested against. */
  type: string | null;
};

/** The relation a harvested link gets until a reviewer names a better one. */
export const HARVEST_REL = "linked from source";

/** Harvested links are proposals, never facts. */
export const HARVEST_CONFIDENCE = 0.5;

/**
 * The words a Wikipedia disambiguator uses for each Mani entity type. A
 * disambiguator is compatible with a type only if one of that type's words
 * appears in it as a whole word. Anything not listed here - a constituency, a
 * year, a place name, "disambiguation" - is compatible with nothing, so the
 * link is dropped rather than guessed at.
 */
const DISAMBIGUATOR_WORDS: Record<string, readonly string[]> = {
  place: [
    "city", "town", "village", "district", "suburb", "area", "ward", "borough", "county", "river", "canal",
    "street", "road", "square", "park", "building", "station", "stadium", "venue", "nightclub", "theatre",
    "museum", "library", "church", "cathedral", "hall", "mill", "bridge", "pub", "hotel", "airport",
  ],
  person: [
    "queen", "king", "prince", "princess", "politician", "footballer", "cricketer", "musician", "singer",
    "songwriter", "actor", "actress", "writer", "author", "poet", "novelist", "painter", "artist", "scientist",
    "physicist", "chemist", "mathematician", "engineer", "architect", "activist", "suffragette", "comedian",
    "broadcaster", "presenter", "journalist", "historian", "philosopher", "economist", "businessman",
    "businesswoman", "industrialist", "inventor", "bishop", "boxer", "cyclist", "athlete", "composer",
    "drummer", "guitarist", "bassist", "rapper", "dj",
  ],
  org: [
    "company", "organisation", "organization", "club", "university", "college", "school", "charity",
    "label", "brewery", "bank", "firm", "society", "union", "party", "retailer", "manufacturer",
  ],
  music: ["band", "group", "duo", "trio", "album", "song", "single", "ep", "orchestra", "choir"],
  work: ["book", "novel", "film", "play", "poem", "painting", "magazine", "newspaper", "series", "programme", "sculpture"],
  event: ["battle", "massacre", "riot", "strike", "festival", "war", "bombing", "disaster", "protest"],
  media: ["photograph", "recording", "engraving", "map"],
};

/**
 * The trailing parenthetical of a wiki title, lower-cased with underscores as
 * spaces, or null when the title has none. A title that only OPENS with a
 * parenthetical, such as "(What's the Story) Morning Glory?", has none.
 */
export function wikiDisambiguator(title: string): string | null {
  const match = /\(([^)]*)\)\s*$/.exec(title.replace(/_/g, " ").trim());
  if (!match || match.index === 0) return null;
  const words = (match[1] ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return words || null;
}

/** True only when the disambiguator is established as naming a subject of this type. */
function disambiguatorFitsType(disambiguator: string, type: string | null | undefined): boolean {
  const words = typeof type === "string" ? DISAMBIGUATOR_WORDS[type] : undefined;
  if (!words) return false;
  const present = new Set(disambiguator.split(" "));
  return words.some((word) => present.has(word));
}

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
  return harvestLinks(links, entities).matched;
}

/**
 * The same matching, with the candidates it REFUSED on disambiguator grounds.
 *
 * The vocabulary is hand written and fail-closed on purpose, so a legitimate
 * link lost to a missing word is indistinguishable from a correctly rejected one
 * unless the refusal is recorded. `dropped` holds only candidates that found a
 * target entity and then failed the type test: a link with no target at all was
 * never a candidate and is not reported.
 */
export function harvestLinks(
  links: readonly string[],
  entities: readonly HarvestEntity[],
): { matched: HarvestEntity[]; dropped: DroppedLink[] } {
  const byTitle = new Map<string, HarvestEntity>();
  for (const entity of entities) {
    const key = normaliseWikiTitle(entity.label);
    if (key && !byTitle.has(key)) byTitle.set(key, entity);
  }
  const matched: HarvestEntity[] = [];
  const dropped: DroppedLink[] = [];
  const seen = new Set<string>();
  const refused = new Set<string>();
  for (const link of links) {
    if (typeof link !== "string" || NAMESPACES.test(link.trim())) continue;
    const key = normaliseWikiTitle(link);
    if (!key || seen.has(key)) continue;
    const hit = byTitle.get(key);
    if (!hit) continue;
    // A disambiguated link is a different subject unless shown otherwise. It is
    // skipped without being marked seen, so a later plain link can still match.
    const disambiguator = wikiDisambiguator(link);
    if (disambiguator && !disambiguatorFitsType(disambiguator, hit.type)) {
      // One row per target plus wording. A page that links the same
      // disambiguated title five times is one missing word, not five.
      const row = `${hit.slug}|${disambiguator}`;
      if (!refused.has(row)) {
        refused.add(row);
        dropped.push({ link, disambiguator, slug: hit.slug, type: hit.type ?? null });
      }
      continue;
    }
    seen.add(key);
    matched.push(hit);
  }
  return { matched, dropped };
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
  return proposeEdgeReport(srcSlug, links, entities, sourcePage).edges;
}

/**
 * `proposeEdges` plus the candidates refused on disambiguator grounds, so a
 * harvest run can report what its vocabulary could not place. An untrustworthy
 * source page yields neither edges nor drops: nothing about that call is
 * evidence of anything.
 */
export function proposeEdgeReport(
  srcSlug: string,
  links: readonly string[],
  entities: readonly HarvestEntity[],
  sourcePage: string,
): { edges: ProposedEdge[]; dropped: DroppedLink[] } {
  const source = safeHttpUrl(sourcePage);
  if (!source) return { edges: [], dropped: [] };
  if (!entities.some((e) => e.slug === srcSlug)) return { edges: [], dropped: [] };
  const { matched, dropped } = harvestLinks(links, entities);
  const edges = matched
    .filter((target) => target.slug !== srcSlug)
    .map((target) => ({
      src_slug: srcSlug,
      dst_slug: target.slug,
      rel: HARVEST_REL,
      confidence: HARVEST_CONFIDENCE,
      source,
    }));
  // A refusal is only worth reporting if it COST something. Drop the entry's
  // own self-link, which is refused for a different reason entirely, and drop
  // any target a plain link reached anyway: the vocabulary lost nothing there.
  const reached = new Set(edges.map((e) => e.dst_slug));
  const worthReporting = dropped.filter((d) => d.slug !== srcSlug && !reached.has(d.slug));
  return { edges, dropped: worthReporting };
}
