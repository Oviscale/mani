// Which checked entries a hydration run may write.
//
// This was a `continue` inside the apply loop of scripts/harvest's sibling
// scripts/hydrate.ts, which opens a database and so has no unit test: deleting
// the guard survived the whole suite. It is a filter now, and it lives here
// where a test can reach it, so writing a bad entry takes a deliberate change
// to a tested function rather than deleting one line from an untested loop.

/** The only field this gate reads. A row may carry anything else beside it. */
export type Checked = { problems: readonly string[] };

export type WriteSelection<T> = { writable: T[]; skipped: T[] };

/**
 * An entry is writable only when NOTHING is wrong with it. Every problem blocks:
 * the script is an import gate, so a half-good entry is not written in part.
 * The row type is preserved, so the caller keeps whatever it needs to do the write.
 */
export function selectWritable<T extends Checked>(checked: readonly T[]): WriteSelection<T> {
  const writable: T[] = [];
  const skipped: T[] = [];
  for (const c of checked) (c.problems.length === 0 ? writable : skipped).push(c);
  return { writable, skipped };
}
