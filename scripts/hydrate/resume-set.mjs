// What counts as already written, when the writer resumes.
//
// build-prose.mjs is resumable: it reads its own output file and skips any slug
// already in it. That file holds two kinds of row - a written body, and a note
// saying why nothing was written. Treating both as done froze every refusal at
// the moment it was made. A slug skipped because the fetched article was about a
// different subject stayed skipped after the source fetch resolved a better
// article and after the subject guard changed.
//
// Measured 1 January 2027: 63 rows in the working set carry a skip, 55 of them
// for "a different subject", and 29 of those 55 pass the CURRENT subjectMatches
// against the CURRENT sources.json. The row for `hulme` records
// resolvedTitle: "Moss Side"; sources.json now says "Hulme".
//
// A skip is therefore a record of one attempt, not a verdict. Only a body is a
// verdict.

/**
 * The slugs that have a written body, and nothing else.
 *
 * A row is written only when `body` holds text. A skip, a provider error and an
 * empty or whitespace-only body are all attempts that produced nothing, so the
 * writer is free to try them again. `typeof` is checked because a body that
 * arrived as a number or an object would otherwise throw on .trim(), and a throw
 * inside the resume set reads as a corrupt output file.
 *
 * @param {Array<{slug: string, body?: unknown}>} results the writer's output file
 * @returns {Set<string>}
 */
export function writtenSlugs(results) {
  const written = new Set();
  for (const row of results ?? []) {
    if (!row?.slug) continue;
    if (typeof row.body !== "string" || row.body.trim() === "") continue;
    written.add(row.slug);
  }
  return written;
}

/**
 * Write a row for a slug, replacing any row already held for it.
 *
 * Appending was safe only while a slug could be visited once. Now that a skipped
 * slug is revisited, appending would leave two rows for it and every consumer
 * that builds a Map by slug would silently take whichever it read last - so the
 * same file could grade differently depending on insertion order. Mutates in
 * place, because the caller writes the same array to disk after every entry.
 *
 * @param {Array<{slug: string}>} results
 * @param {{slug: string}} row
 * @returns {Array<{slug: string}>} the same array
 */
export function upsertResult(results, row) {
  const at = results.findIndex((r) => r?.slug === row.slug);
  if (at === -1) results.push(row);
  else results[at] = row;
  return results;
}
