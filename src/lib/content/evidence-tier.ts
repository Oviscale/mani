/**
 * Evidence tier.
 *
 * Replaces a boolean. `evidenced` was true whenever any URL was present, so an
 * entry standing on one Wikipedia article — or on a page about somebody else —
 * rendered identically to one standing on five independent publishers.
 *
 * What counts as a source: a news report (a brief mention included), a
 * long-standing website, an organisation's or venue's own site, a council or
 * university page, a registry entry, an archive catalogue record. Two separate
 * reports by the same publisher are two sources.
 *
 * What does not: a mirror of a page already counted. That is the only collapse
 * applied here. An earlier design merged whole publisher families as
 * "independence groups", which suppressed real evidence and put the bar out of
 * reach for exactly the community material this graph exists to carry.
 */

/** Wikimedia-operated hosts. Definitionally one source under many hostnames. */
const WIKIMEDIA_SUFFIXES = [
  "wikipedia.org",
  "wikimedia.org",
  "wikidata.org",
  "wikisource.org",
  "wikiquote.org",
  "wiktionary.org",
  "wikibooks.org",
  "wikinews.org",
  "wikiversity.org",
  "wikivoyage.org",
  "mediawiki.org",
] as const;

/**
 * Third-party sites that republish Wikipedia. These are NOT collapsed, because
 * collapsing a host that turns out not to be a mirror silently deletes real
 * evidence. They are flagged for review instead. Promote one into
 * WIKIMEDIA_SUFFIXES only after fetching it and confirming the content is a
 * republication.
 */
export const SUSPECTED_MIRRORS = [
  "dbpedia.org",
  "wikiwand.com",
  "alchetron.com",
  "everipedia.org",
  "wikizero.com",
  "kiddle.co",
  "wiki2.org",
  "wikipedia.com",
] as const;

function hostOf(url: unknown): string | null {
  if (typeof url !== "string" || url.length === 0) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

function matchesSuffix(host: string, suffix: string): boolean {
  return host === suffix || host.endsWith(`.${suffix}`);
}

export function isWikimedia(url: unknown): boolean {
  const host = hostOf(url);
  if (host === null) return false;
  return WIKIMEDIA_SUFFIXES.some((suffix) => matchesSuffix(host, suffix));
}

/**
 * The key a page counts under. Every Wikimedia property collapses to one key;
 * every other page counts under its own host and path, so two reports by one
 * publisher remain two sources.
 */
export function mirrorKey(url: unknown): string | null {
  const host = hostOf(url);
  if (host === null) return null;
  if (isWikimedia(url)) return "wikimedia";
  try {
    // The fragment is dropped: one page quoted twice at different anchors is
    // one page. The query is kept, because it can select a different record.
    const parsed = new URL(url as string);
    return `${host}${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

export type PageCount = {
  count: number;
  wikimedia: number;
  suspectedMirrors: string[];
};

export function distinctPages(urls: readonly unknown[]): PageCount {
  const keys = new Set<string>();
  const flagged = new Set<string>();
  for (const url of urls) {
    const key = mirrorKey(url);
    if (key === null) continue;
    keys.add(key);
    const host = hostOf(url);
    if (host !== null && SUSPECTED_MIRRORS.some((m) => matchesSuffix(host, m))) flagged.add(host);
  }
  return {
    count: keys.size,
    wikimedia: keys.has("wikimedia") ? 1 : 0,
    suspectedMirrors: Array.from(flagged).sort(),
  };
}

export type EvidenceTier = 0 | 1 | 2 | 3;

/**
 * Tier 3 needs five distinct pages, at most one of them Wikimedia, and three
 * cited in the body. Tier 2 is three or four on the same terms. Tier 1 is one
 * or two and publishes only after human review. Tier 0 does not publish.
 *
 * `borrowedSubject` caps an entry at tier 1: its only page is about another
 * entity, so the pages it cites do not speak to it directly. The evidence is
 * kept and shown — refusing the page was the error in an earlier design — but
 * it cannot carry a high tier.
 */
export function evidenceTier(input: {
  pages: readonly unknown[];
  citedInBody?: number;
  borrowedSubject?: boolean;
}): EvidenceTier {
  const pages = distinctPages(input.pages);
  if (pages.count === 0) return 0;
  if (input.borrowedSubject === true) return 1;
  if (pages.count <= 2) return 1;
  const nonWikimedia = pages.count - pages.wikimedia;
  if (pages.count >= 5 && pages.wikimedia <= 1 && nonWikimedia >= 4 && (input.citedInBody ?? 0) >= 3) return 3;
  return 2;
}
