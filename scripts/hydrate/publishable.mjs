// Whether a judged, validated body may be written into a text manifest.
//
// Split out of build-manifests.mjs so the decision can be tested directly rather
// than by running the CLI and reading a count.
//
// Publication used to require layerIgnoringImages === 1, which means TWELVE
// distinct cited sources. That conflated two different things: whether an entry
// is correct, and how much has ever been written about its subject.
//
// Measured on the 24 web-sourced bodies on 1 January 2027, after two prune
// rounds: 4 reached the layer 1 text floors and the manifest published 0 of 24.
// The median entry had 8 distinct sources against a floor of 12, and two rounds
// of gathering across government, charity, archive, museum, university and news
// sites could not find more. These are small Manchester community subjects and
// the pages do not exist.
//
// So the floor that moved is the SOURCE COUNT, and only that. A body must still
// be lexically clean, still pass the judge on its own hash, and still clear the
// word, section and lead-paragraph floors: `missing` may contain nothing but
// citedReferences and image. The hydration layer is still computed and still
// shown on the page, so a reader sees the entry's own source count rather than
// being told it is something it is not.
//
// Five distinct sources is the hard floor. Below that there is not enough to
// write an encyclopaedia entry from, whatever the judge says about the
// sentences that were written.
const MIN_DISTINCT_SOURCES = 5;

const LEXICALLY_CLEAN = (r) => r.ungrounded === 0 && r.inventedYears === 0
  && r.uncitedSentences === 0 && (r.bannedPhrases ?? []).length === 0 && r.markersOutOfRange === 0;

/**
 * @param {{body?: string, slug: string}} entry
 * @param {object|undefined} report   the validator's row for this body
 * @param {object|undefined} verdict  the judge's row for this body
 * @param {(text: string) => string} hash
 */
export function publishable(entry, report, verdict, hash) {
  if (!entry?.body || !report || !verdict) return false;
  if (report.bodyHash !== hash(entry.body)) return false;
  if (verdict.verdict !== "pass" || verdict.bodyHash !== hash(entry.body)) return false;
  if (!LEXICALLY_CLEAN(report)) return false;
  // The original rule, unchanged: a body at the layer 1 text floors publishes.
  // Keeping it as its own branch means this change can only ever WIDEN what is
  // published, never narrow it - which is what a golden fixture here proved was
  // needed, by not carrying a distinctSources field at all.
  if (report.layerIgnoringImages === 1) return true;

  const missing = new Set(report.missing ?? []);
  missing.delete("citedReferences");
  missing.delete("image");
  if (missing.size > 0) return false;
  return Number(report.distinctSources ?? 0) >= MIN_DISTINCT_SOURCES;
}
