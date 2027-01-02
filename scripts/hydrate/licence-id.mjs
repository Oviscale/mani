// A licence as a page writes it, turned into the machine id the validator expects.
//
// hydrate-image.ts passes an entry's `license` field straight to the media
// validator as `licence`, where it is matched against the keys of FREE_LICENCES -
// "cc-by-sa-4.0", "pd", "attributed". A file-description page, and any research
// that reads one, writes "CC BY-SA 4.0" or "Public domain" instead, which fails
// the licence check with a reason naming a licence nobody declared.
//
// Matching is by an EXPLICIT table, never by substring. "CC BY-NC-SA 4.0"
// contains "BY-SA 4.0"; a loose match would publish a non-commercial image as
// CC BY-SA, which is the single outcome this layer exists to prevent. Anything
// not in the table returns null and the caller refuses the record.

/** Collapses case, punctuation and spacing so one key covers a page's variants. */
const fold = (text) => String(text)
  .toLowerCase()
  // Before the generic "attribution" rewrite below, which would otherwise turn
  // this whole phrase into "used-with-by".
  .replace(/used\s+with\s+attribution/g, "attributed")
  .replace(/creative\s+commons/g, "cc")
  .replace(/attribution[-\s]*sharealike/g, "by-sa")
  .replace(/\battribution\b/g, "by")
  .replace(/[\s_]+/g, "-")
  .replace(/-+/g, "-")
  .replace(/^-|-$/g, "");

const TABLE = new Map([
  ["pd", "pd"],
  ["public-domain", "pd"],
  ["cc0", "cc0"],
  ["cc0-1.0", "cc0"],
  ["cc-by-2.0", "cc-by-2.0"],
  ["cc-by-3.0", "cc-by-3.0"],
  ["cc-by-4.0", "cc-by-4.0"],
  ["cc-by-sa-2.0", "cc-by-sa-2.0"],
  ["cc-by-sa-3.0", "cc-by-sa-3.0"],
  ["cc-by-sa-3.0-de", "cc-by-sa-3.0-de"],
  ["cc-by-sa-4.0", "cc-by-sa-4.0"],
  ["attributed", "attributed"],
  ["used-with-attribution", "attributed"],
]);

/**
 * The licence id for a declared licence string, or null when it is not one this
 * project publishes.
 *
 * @param {string} declared the licence as written on the page
 * @returns {string|null}
 */
export function licenceId(declared) {
  if (typeof declared !== "string") return null;
  const key = fold(declared);
  if (key === "") return null;
  return TABLE.get(key) ?? null;
}
