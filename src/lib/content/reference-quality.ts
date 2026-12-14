// What counts as a source. Pure, so the rule is unit-testable and the grader,
// the hydration script and the node page all count the same thing.
//
// A reference ENTRY is not a source. Twenty entries that repeat one page are
// one source, and an entry with no title, no working link or no real access
// date cannot be checked by a reader at all. So a reference counts only when it
// is well-formed, and then only once per distinct source.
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

function normalisedTitle(title: unknown): string {
  if (typeof title !== "string") return "";
  return title.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Why a reference cannot count toward any floor, or null when it is well-formed. */
export function referenceProblem(ref: MaybeReference): string | null {
  if (!ref || typeof ref !== "object") return "reference is not an object";
  if (!normalisedTitle(ref.title)) return "title is empty";
  if (!referenceHost(ref.url)) return "url is not an http(s) link";
  if (!isRealIsoDate(ref.accessed)) return "accessed is not a real YYYY-MM-DD date";
  return null;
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
  // A host holds no space, so the first space always separates host from title.
  return `${referenceHost(ref.url)} ${normalisedTitle(ref.title)}`;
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

/** The first well-formed reference, for a page that needs one link to show as its evidence. */
export function firstWellFormedReference(references: readonly MaybeReference[] | null | undefined): WikiReference | null {
  for (const ref of Array.isArray(references) ? references : []) {
    if (isWellFormedReference(ref)) return ref;
  }
  return null;
}
