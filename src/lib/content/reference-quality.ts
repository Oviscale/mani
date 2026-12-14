// What counts as a source. Almost pure - the future-date test reads the clock,
// and nothing else does - so the rule is unit-testable and the grader,
// the hydration script and the node page all count the same thing.
//
// A reference ENTRY is not a source. Twenty entries that repeat one page are
// one source, and an entry with no title or no working link cannot be checked
// by a reader at all. So a reference counts only when it is well-formed, and
// then only once per distinct source.
//
// The accessed date is NOT part of being well-formed. Requiring it (14 December
// 2026) disqualified 389 of the 476 references in data/manifests: 319 of the 325
// reference-bearing rows there, which are 270 distinct slugs, counted zero
// distinct sources while still listing real, titled, linked references. That is
// measured on the manifests, NOT on the live database the node page reads, and
// how long the strict rule was actually deployed was never established.
// A reader can open a titled http(s) link without knowing when someone last did.
// So the date is validated only when it is present: a stated date that is not a
// real YYYY-MM-DD day, or one in the future, is still a defect. Those two rules
// match `scripts/hydrate.ts` deliberately — until 14 December 2026 the script
// refused an empty string and a future date while this file accepted both, so
// the same reference was storable or malformed depending on which looked at it.
//
// The standard is docs/design/HYDRATION-PLAN-GROKIPEDIA-PARITY.md, section 5.

import type { WikiReference } from "@/lib/graph/shape";
import { isRealIsoDate } from "./iso-date.ts";

type MaybeReference = WikiReference | null | undefined;

/** The reference's host, lower-cased with any leading `www.` removed; null unless http(s). */
export function referenceHost(url: unknown): string | null {
  if (typeof url !== "string" || !url.trim()) return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
    return host || null;
  } catch {
    return null;
  }
}

/**
 * Characters that occupy no width: zero-width space, non-joiner, joiner, word
 * joiner, BOM and the direction overrides. A title made only of these looks
 * empty to a reader but was not empty to `trim()`, so a zero-width space passed as a
 * title until 14 December 2026 and was stored.
 */
const INVISIBLE = /[\u200B\u200C\u200D\u200E\u200F\u2028\u2029\u202A\u202B\u202C\u202D\u202E\u2060\u2061\u2062\u2063\u2064\u2066\u2067\u2068\u2069\uFEFF]/g;

function normalisedTitle(title: unknown): string {
  if (typeof title !== "string") return "";
  return title.normalize("NFKC").replace(INVISIBLE, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Why a STATED accessed date cannot be trusted, or null. An absent date is not a
 * problem; a present one must be a real zero-padded YYYY-MM-DD day.
 */
/**
 * One day of slack on the future test. A reader at UTC+13 reaches their own
 * "tomorrow" in UTC terms while it is still today here, and comparing against
 * UTC midnight refused them their own date — in the UK, for an hour every
 * summer night. Two days out is still refused.
 */
const FUTURE_SLACK_MS = 86_400_000;

/**
 * Why a STATED accessed date cannot be trusted, or null. An absent, null or
 * empty date is not a problem; a present one must be a real zero-padded
 * YYYY-MM-DD day that is not meaningfully in the future.
 *
 * Exported because `scripts/hydrate.ts` calls it. It used to carry its own regex
 * plus `new Date()`, which rolls 2023-02-30 to 2 March, so the script STORED
 * three impossible calendar dates this file called malformed. One definition now.
 */
export function accessedDateProblem(accessed: unknown): string | null {
  if (accessed === undefined || accessed === null) return null;
  if (typeof accessed === "string" && accessed.trim() === "") return null;
  if (!isRealIsoDate(accessed)) return "accessed is not a real YYYY-MM-DD date";
  if (Date.parse(`${accessed}T00:00:00Z`) > Date.now() + FUTURE_SLACK_MS) return "accessed is a date in the future";
  return null;
}

function accessedProblem(accessed: unknown): string | null {
  return accessedDateProblem(accessed);
}

/** True when no url was stated at all, as against one stated and unusable. */
function urlIsAbsent(url: unknown): boolean {
  return url === undefined || url === null || (typeof url === "string" && url.trim() === "");
}

/**
 * What identifies a source with no link: its author, or failing that its
 * publisher, normalised and TAGGED with which of the two it came from. Empty
 * when neither is given. `note` deliberately does not count: it is free text
 * and holds anything from a publisher to a page range.
 */
function offlineAttribution(ref: WikiReference): string {
  const author = normalisedTitle(typeof ref.author === "string" ? ref.author : "");
  if (author) return `author:${author}`;
  const publisher = normalisedTitle(typeof ref.publisher === "string" ? ref.publisher : "");
  // The field is part of the identity. Without it a book AUTHORED by Carnegie
  // and one PUBLISHED by Carnegie, sharing a title, collapse into one source.
  return publisher ? `publisher:${publisher}` : "";
}

/** Why a reference cannot count toward any floor, or null when it is well-formed. */
export function referenceProblem(ref: MaybeReference): string | null {
  if (!ref || typeof ref !== "object") return "reference is not an object";
  if (!normalisedTitle(ref.title)) return "title is empty";
  // A url that was STATED must be usable. Only a genuinely absent one falls
  // through to the offline test, or `javascript:` would be rescued by an author.
  if (!urlIsAbsent(ref.url)) {
    if (!referenceHost(ref.url)) return "url is not an http(s) link";
  } else if (!offlineAttribution(ref)) {
    return "url is not an http(s) link and no author or publisher names the source";
  }
  return accessedProblem(ref.accessed);
}

export function isWellFormedReference(ref: MaybeReference): ref is WikiReference {
  return referenceProblem(ref) === null;
}

/**
 * The identity of a source: normalised host plus normalised title. Null for a
 * reference that is not well-formed, which has no identity to count.
 */
export function sourceKey(ref: MaybeReference): string | null {
  if (!isWellFormedReference(ref)) return null;
  const host = referenceHost(ref.url);
  // A host holds no space, so the first space always separates host from title.
  if (host) return `${host} ${normalisedTitle(ref.title)}`;
  // A source with no link is identified by who made it plus its title. The
  // `offline:` prefix keeps that key out of the host namespace, so a book can
  // never collide with a web page of the same title.
  return `offline:${offlineAttribution(ref)} ${normalisedTitle(ref.title)}`;
}

export type SourceCount = {
  /** Distinct, well-formed sources. The only number a floor may be measured against. */
  distinct: number;
  /** Entries that are not well-formed and so count for nothing. */
  malformed: number;
  /** Well-formed entries that repeat a source already counted. */
  duplicates: number;
};

export function countDistinctSources(references: readonly MaybeReference[] | null | undefined): SourceCount {
  const seen = new Set<string>();
  let malformed = 0;
  let duplicates = 0;
  for (const ref of Array.isArray(references) ? references : []) {
    const key = sourceKey(ref);
    if (key === null) malformed += 1;
    else if (seen.has(key)) duplicates += 1;
    else seen.add(key);
  }
  return { distinct: seen.size, malformed, duplicates };
}

/** The first well-formed reference, link or no link. */
export function firstWellFormedReference(references: readonly MaybeReference[] | null | undefined): WikiReference | null {
  for (const ref of Array.isArray(references) ? references : []) {
    if (isWellFormedReference(ref)) return ref;
  }
  return null;
}

/**
 * The first well-formed reference that actually carries a usable link, for a
 * page that needs somewhere to point its evidence link. Since 14 December 2026
 * a well-formed reference need not have a url at all, so a page MUST use this
 * rather than `firstWellFormedReference`, or an offline book listed first would
 * silently empty the link.
 */
export function firstLinkableReference(references: readonly MaybeReference[] | null | undefined): WikiReference | null {
  for (const ref of Array.isArray(references) ? references : []) {
    if (isWellFormedReference(ref) && referenceHost(ref.url)) return ref;
  }
  return null;
}
