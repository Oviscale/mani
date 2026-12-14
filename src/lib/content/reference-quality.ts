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
 * Characters that occupy no width. A title made only of these looks empty to a
 * reader but is not empty to `trim()`, so it was stored.
 *
 * This was a hand-written list of 22 code points until 14 December 2026, when an
 * adversarial review found thirteen it missed \u2014 the soft hyphen, the combining
 * grapheme joiner, the Arabic letter mark, both Hangul fillers, the Braille
 * blank, variation selectors, the tag characters, the interlinear annotation
 * marks and the object replacement character. Enumerating invisibility by hand
 * does not work; it is a property of the character, so ask Unicode for it.
 *
 * `Default_Ignorable_Code_Point` covers most of them, `Cf` adds the interlinear
 * annotation marks it deliberately excludes, and `Cc` the C0/C1 controls. Only
 * two need naming: the Braille blank and the object replacement character, which
 * are printing characters (`So`) that happen to render as nothing. U+2028 and
 * U+2029 are not here because they are whitespace, and the `\s+` collapse below
 * already handles them.
 *
 * `Co`, `Cs` and `Cn` were added in the second round: private use, lone
 * surrogates and unassigned or noncharacter code points all render as a box or
 * nothing, and a title of them is not a title either.
 */
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cc}\p{Co}\p{Cs}\p{Cn}\u2800\uFFFC\u{1D159}]/gu;

/** A string of nothing but combining marks has no base character to attach to. */
const ONLY_MARKS = /^\p{M}+$/u;

/**
 * Whether a value shows a reader nothing.
 *
 * Deliberately separate from `identity` below, because emptiness and identity
 * are different questions and conflating them caused a real collision. Stripping
 * every invisible character to build a KEY folded the England and Scotland flag
 * emoji onto each other: both are U+1F3F4 followed by tag characters, and the
 * tag characters are exactly what distinguishes them. So identity strips almost
 * nothing, and this strips everything.
 */
function isVisuallyEmpty(value: unknown): boolean {
  if (typeof value !== "string") return true;
  const bare = value.replace(INVISIBLE, "").replace(/\s+/g, "").trim();
  // A lone combining acute shows nothing on its own. Marks are only rejected
  // when they are ALL that is left; `identity` never strips them, so "caf\u00E9"
  // cannot fold onto "cafe".
  return bare === "" || ONLY_MARKS.test(bare);
}

/**
 * What two references must share to be the same source.
 *
 * NFKC on purpose: "x\u00B2" and "x2", "H\u2082O" and "H2O", "\uFB01sh" and "fish" are the same
 * title typed differently, and counting them as two sources would overstate the
 * evidence behind a page. Only control characters are removed, so U+001F cannot
 * be smuggled into a key segment; everything else that a reader can tell apart,
 * including tag characters and zero-width joiners, is kept.
 */
function identity(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.normalize("NFKC").replace(/\p{Cc}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** The identity of a title, or "" when it shows a reader nothing. */
function normalisedTitle(title: unknown): string {
  return isVisuallyEmpty(title) ? "" : identity(title);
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
function offlineAttribution(ref: WikiReference): readonly [field: string, value: string] | null {
  const author = normalisedTitle(typeof ref.author === "string" ? ref.author : "");
  // The field is part of the identity. Without it a book AUTHORED by Carnegie
  // and one PUBLISHED by Carnegie, sharing a title, collapse into one source.
  if (author) return ["author", author];
  const publisher = normalisedTitle(typeof ref.publisher === "string" ? ref.publisher : "");
  return publisher ? ["publisher", publisher] : null;
}

/**
 * Joins the parts of a source key.
 *
 * It is U+001F because that is a character no part can contain: `normalisedTitle`
 * strips every control character, so it cannot appear in a host, an attribution
 * or a title. A space could, and did — an adversarial review found that author
 * "John" with title "Smith History" produced the same key as author "John Smith"
 * with title "History", so two different books counted as one source.
 */
const KEY_SEP = "\u001F";

/**
 * Why an optional field cannot be rendered, or null.
 *
 * Until 14 December 2026 nothing checked these. `author: {name:"A"}` passed both
 * gates, and the page interpolates it straight into the reference list, so a
 * reader saw "[object Object], " and `src/lib/graph/jsonld.ts` published the raw
 * object. Absent and null stay fine; a value that is PRESENT must be renderable.
 */
function optionalFieldProblem(ref: MaybeReference & object, field: "author" | "note" | "publisher"): string | null {
  const v = (ref as Record<string, unknown>)[field];
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") return `${field} is not a string`;
  // The SAME emptiness rule as the title. `trim()` alone accepted a zero-width
  // space author and a soft-hyphen publisher, which render as a stray separator
  // and a dangling comma in the reference list.
  if (isVisuallyEmpty(v)) return `${field} is empty`;
  return null;
}

/**
 * Whether a year can be printed as one.
 *
 * The first attempt only asked for "finite, or one to four digits", which let
 * through -5, 0, 1.5, 1e21, " 12 " and "0012". The page prints the value raw
 * inside brackets, so each of those reached a reader. One stored form: a whole
 * number from 1 to 9999, written either as a number or as the same digits with
 * no padding and no surrounding space.
 */
function isUsableYear(year: unknown): boolean {
  if (typeof year === "number") return Number.isInteger(year) && year >= 1 && year <= 9999;
  return typeof year === "string" && /^[1-9]\d{0,3}$/.test(year);
}

/** Why a reference cannot count toward any floor, or null when it is well-formed. */
export function referenceProblem(ref: MaybeReference): string | null {
  if (!ref || typeof ref !== "object") return "reference is not an object";
  if (!normalisedTitle(ref.title)) return "title is empty";
  for (const field of ["author", "note", "publisher"] as const) {
    const fault = optionalFieldProblem(ref, field);
    if (fault) return fault;
  }
  // `year` is rendered inside brackets. A number or a numeric string is fine;
  // anything else is not a year.
  const year = (ref as Record<string, unknown>).year;
  if (year !== undefined && year !== null && !isUsableYear(year)) return "year is not a year";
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
  if (host) return ["host", host, normalisedTitle(ref.title)].join(KEY_SEP);
  // A source with no link is identified by who made it plus its title. The
  // `offline` namespace keeps that key out of the host namespace, so a book can
  // never collide with a web page of the same title.
  const attribution = offlineAttribution(ref);
  // Unreachable: a reference with no host and no attribution is not well-formed,
  // and this function returned null for it above. Kept because the type says so.
  if (!attribution) return null;
  return ["offline", attribution[0], attribution[1], normalisedTitle(ref.title)].join(KEY_SEP);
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
