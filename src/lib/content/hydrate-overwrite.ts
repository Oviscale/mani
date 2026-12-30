// Whether a hydration write would make an entity WORSE than it already is.
//
// Both hydration scripts write with a bare `update entities set ... where slug = $1`,
// which replaces whatever is there. That is correct for a thin row and wrong for a
// rich one, and nothing in either script could tell the difference. Measured against
// production on 30 December 2026, before this file existed, a single Wikipedia pass
// over the 227 in-scope nodes would have replaced 179 already-approved images, 54
// galleries, 60 summaries longer than 600 characters and 51 reference lists holding
// more than one entry. None of that is hydration; it is a downgrade with a ledger
// entry that reads like an improvement.
//
// So the question each verdict answers is narrow and comparative: is the candidate
// at least as good as what is already in the row? A richer row wins by default, and
// replacing one takes an explicit `--replace`, which is recorded.
//
// These are pure functions for the same reason selectWritable is: the guard they
// replace would otherwise be a `continue` inside a loop that opens a database, and
// such a line cannot be reached by a test, so deleting it survives the suite.

/** What the database already holds for a node, as the scripts read it. */
export type ExistingText = {
  summary: string | null;
  /** references_json as it comes back from Postgres: an array, or null. */
  references: unknown;
};

export type ExistingMedia = {
  media_url: string | null;
  media_state: string | null;
  /** gallery as it comes back from Postgres: an array, or null. */
  gallery: unknown;
};

/**
 * A discriminated union, not `{ write: boolean; reason: string | null }`. A refusal
 * ALWAYS carries its reason and a permission never does, and saying so in the type
 * means a caller that logs the reason needs no fallback string - which is where a
 * silent "refused" with no explanation would otherwise creep into the ledger.
 */
export type Verdict = { write: true; reason: null } | { write: false; reason: string };

const WRITE: Verdict = { write: true, reason: null };
const refuse = (reason: string): Verdict => ({ write: false, reason });

/**
 * Postgres jsonb comes back parsed, but a column written as text, or a row read
 * through a driver configured differently, arrives as a STRING. Counting that as
 * zero told the guard the row held nothing and let the write through, so a string
 * is parsed before it is counted rather than treated as absent.
 */
const asArray = (value: unknown): readonly unknown[] => {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  }
  return [];
};

const countOf = (value: unknown): number => asArray(value).length;

/**
 * How many DIFFERENT sources a reference list cites.
 *
 * Length alone said three references beat three, so a list of one URL repeated
 * three times passed a curated list of three distinct ones. A reference without a
 * url still counts once, because an offline book is a real source.
 */
const distinctSources = (value: unknown): number => {
  const seen = new Set<string>();
  let unkeyed = 0;
  for (const item of asArray(value)) {
    const url = (item as { url?: unknown } | null)?.url;
    if (typeof url === "string" && url.trim()) seen.add(url.trim().toLowerCase().replace(/\/+$/, ""));
    else unkeyed += 1;
  }
  return seen.size + unkeyed;
};

/**
 * A text write is refused when it would shorten the summary or shrink the
 * reference list.
 *
 * Length is a crude measure of a summary and a deliberate one. The alternative -
 * judging which of two summaries is better - is not something this gate can do, and
 * the failure it exists to stop is unambiguous: a 1,400-character hand-written
 * entry replaced by a 900-character generated one. Equal length passes, so a
 * re-run that writes the same text is not blocked.
 *
 * Both fields are compared independently, because a longer summary with fewer
 * references is still a loss of sourcing.
 */
export function textWriteVerdict(existing: ExistingText, candidate: { summary: string; references: readonly unknown[] }): Verdict {
  const had = (existing.summary ?? "").trim().length;
  const now = candidate.summary.trim().length;
  if (had > now) return refuse(`existing summary is longer (${had}c held, ${now}c offered)`);
  const hadRefs = distinctSources(existing.references);
  const nowRefs = distinctSources(candidate.references);
  if (hadRefs > nowRefs) {
    return refuse(`existing reference list cites more sources (${hadRefs} held, ${nowRefs} offered)`);
  }
  return WRITE;
}

/**
 * An image write is refused when the row already carries a DIFFERENT approved image.
 *
 * `media_state = 'approved'` means a human or a validator has already passed that
 * picture for this node. Overwriting it with another one is a replacement decision,
 * not an enrichment, and it also discards the gallery, which hydrate-image.ts sets
 * wholesale. Writing the same URL again is allowed, so re-running a batch is safe.
 */
export function imageWriteVerdict(existing: ExistingMedia, candidate: { url: string }): Verdict {
  // The gallery is checked FIRST, and it is checked even when the lead image is
  // identical, because hydrate-image.ts does not add to the gallery - it REPLACES
  // it with a one-item array built from the image it just wrote. So a row holding
  // five pictures loses four of them to a write that changes nothing else. The
  // empty-URL shortcut used to come first, which meant a gallery attached to a row
  // with no lead image was not protected at all.
  const gallery = countOf(existing.gallery);
  if (gallery > 1) return refuse(`already holds a gallery of ${gallery}; a write would reduce it to one`);

  const held = (existing.media_url ?? "").trim();
  if (!held) return gallery > 0 ? refuse(`already holds a gallery of ${gallery}`) : WRITE;
  if (held === candidate.url.trim()) return WRITE;
  // Compared in lower case: the column holds "approved" today, but a guard that
  // turns off when a value is capitalised is not a guard.
  if ((existing.media_state ?? "").trim().toLowerCase() === "approved") return refuse(`already holds an approved image (${held})`);
  if (gallery > 0) return refuse(`already holds a gallery of ${gallery}`);
  return WRITE;
}
