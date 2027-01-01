// Applies reviewed Wikipedia-title overrides to a hydration worklist.
//
// worklist.mjs reads each entity's article title from its own `source` column,
// so an entity with an empty source was never fetched (alan-turing,
// factory-records, joy-division, new-order, tony-wilson and the Manchester Baby
// among them), and an entity whose source pointed at the wrong article was
// fetched against someone else's page - five different slugs had all been given
// "Kath Locke".
//
// An override supplies a title and nothing else. The subject gate, the citation
// rule, the validator and the judge all still run, so a title that turns out to
// be the wrong subject is still refused downstream. The justification for each
// override is the first sentence of the article that was fetched to check it,
// recorded in data/hydrate/title-overrides.json.

/** A worklist with the overrides applied, and a full account of each one. */
export function applyTitleOverrides(worklist, overrides) {
  const out = worklist.map((row) => ({ ...row }));
  const bySlug = new Map(out.map((row) => [row.slug, row]));
  const applied = [];
  const missing = [];
  const unchanged = [];
  const refused = [];
  for (const override of overrides ?? []) {
    const title = typeof override?.title === "string" ? override.title.trim() : "";
    const row = bySlug.get(override?.slug);
    if (!row) { missing.push(override?.slug); continue; }
    // A blank override would silently un-source a row that is already fetching.
    if (title === "") { refused.push(override.slug); continue; }
    if (row.title === title) { unchanged.push(override.slug); continue; }
    applied.push({ slug: override.slug, was: row.title ?? null, now: title });
    row.title = title;
  }
  return { worklist: out, applied, missing, unchanged, refused };
}
