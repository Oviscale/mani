/**
 * Every number and claim the landing page shows, with the query behind it.
 *
 * The hero used to read "every entry traced back to a real source" beside a
 * tile labelled "Written & cited" whose value was
 * `count(*) filter (where hydrated_at is not null)` — which is why it equalled
 * the entry count exactly. `hydrated_at` records that a summary was written,
 * not that anything was cited, so the tile named a property the query did not
 * measure, and the sentence above it claimed a property the data does not have:
 * 181 of 270 entries stand on Wikipedia alone, and up to 32 cite a page whose
 * subject is a different entity.
 *
 * The rule this module exists to enforce: a figure may appear on a public page
 * only if it is declared here with the query that produces it, and its label
 * may claim only what that query measures.
 */

export type PublicStat = {
  key: string;
  label: string;
  /** The query that produces it. */
  sql: string;
  /** What the label is NOT allowed to imply, where that has been got wrong before. */
  doesNotMean?: string;
};

export const PUBLIC_STATS = {
  entries: {
    key: "entries",
    label: "Entries",
    sql: "count(*) where superseded_at is null and status = 'published'",
  },
  connections: {
    key: "connections",
    label: "Connections",
    sql: "count(*) from edges where both endpoints are published",
  },
  writtenUp: {
    key: "writtenUp",
    label: "Written up",
    sql: "count(*) filter (where hydrated_at is not null)",
    doesNotMean:
      "cited, sourced or verified. hydrated_at records that a summary was written. The label read 'Written & cited' and claimed citation this query does not measure.",
  },
  images: {
    key: "images",
    label: "CC images",
    sql: "count(*) filter (where media_state = 'approved' and media_url is not null)",
  },
} as const satisfies Record<string, PublicStat>;

export type PublicStatKey = keyof typeof PUBLIC_STATS;

export const PUBLIC_STAT_KEYS = Object.keys(PUBLIC_STATS) as PublicStatKey[];

/**
 * Claims about sourcing cannot be made from the current schema. Distinct-page
 * counting needs mirror collapse, which SQL over `references_json` cannot do:
 * `jsonb_array_length` counts entries, and five entries pointing at five
 * Wikipedia articles are one source. A sourcing figure returns here when the
 * evidence-tier column exists.
 */
export const SOURCING_STAT_AVAILABLE = false;
