// The claims one entry puts to the judge.
//
// Extracted from judge-prose.mjs on 1 January 2027 so the selection can be
// tested without a model call, and because it was sending empty claims.
//
// A line carrying a marker but no prose - a bare "[1]" on its own line, of which
// one body had twenty-five - strips to the empty string and was pushed as an
// item anyway. The judge answered "no claim provided" and the pipeline recorded
// that as a refusal: twenty-one of sixty-eight refusals in one run were empty
// items. Refusals are counted against the one-third share guard that holds an
// entry for rewrite, so empty claims could hold an entry whose prose was never
// in question, and prune-judged.mjs would then look for "" in the body.
export const MIN_CLAIM = 3;

// `deps` carries the functions from validate-prose.mjs, so this module stays
// free of the repo-root import that made four scripts unrunnable from any other
// directory.
export function itemsFor(entry, deps, passagesFor) {
  const { sentencesOf, markersIn, stripMarkers } = deps;
  const items = [];
  const skipped = { noMarker: 0, noSource: 0, noClaim: 0 };
  for (const sentence of sentencesOf(entry.body)) {
    const markers = markersIn(sentence);
    if (markers.length === 0) { skipped.noMarker += 1; continue; }
    const claim = stripMarkers(sentence).replace(/\s{2,}/g, " ").trim();
    // Before the source is assembled: a bare marker is not a claim, and building
    // its passages costs the same as building a real one's.
    if (claim.length < MIN_CLAIM) { skipped.noClaim += 1; continue; }
    const source = markers
      .map((i) => passagesFor(entry.sourceText?.[i - 1] ?? "", sentence))
      .filter(Boolean).join("\n---\n");
    if (!source) { skipped.noSource += 1; continue; }
    items.push({ sentence: claim, source, markers });
  }
  return { items, skipped };
}
