// The typed infobox. Pure: validation only, no DB and no React, so every
// rejection rule is unit-testable.
//
// Facts live in `entities.facts` as a JSON array of
// { label, value, as_of?, source_url? }. A fact is rendered only if it passes
// every rule here; a malformed fact is dropped rather than shown half-formed.

/** A validated infobox row, ready to render. */
export type NodeFact = {
  label: string;
  value: string;
  /** The date a volatile figure was true, YYYY-MM-DD, or null. */
  asOf: string | null;
  /** The page the figure was read from, http(s) only, or null. */
  sourceUrl: string | null;
};

/** More rows than this is malformed data, not an infobox. */
const MAX_FACTS = 40;
const MAX_LEN = 200;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The fields each entity type is expected to carry, in render order. This is the
 * checklist hydration works to; it is deliberately absent for an unknown type so
 * nothing is invented for one.
 */
export const FACT_FIELDS_BY_TYPE: Record<string, readonly string[]> = {
  place: ["Founded", "Population", "Area", "Local authority", "Postcode district", "Grid reference", "Listed status"],
  person: ["Born", "Died", "Birthplace", "Known for", "Occupation", "Active", "Affiliation"],
  org: ["Founded", "Dissolved", "Type", "Headquarters", "Founder", "Sector", "Successor"],
  music: ["Formed", "Disbanded", "Genre", "Origin", "Members", "Label", "Notable release"],
  work: ["Published", "Author", "Form", "Publisher", "Subject", "Held at"],
  event: ["Date", "Location", "Participants", "Outcome", "Casualties", "Commemorated by"],
  media: ["Created", "Creator", "Medium", "Held at", "Rights", "Accession number"],
};

function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_LEN) return null;
  // Angle brackets never belong in a fact, and refusing them keeps any markup
  // out of the page even if a renderer were later changed to trust this string.
  if (/[<>]/.test(trimmed)) return null;
  return trimmed;
}

function cleanDate(value: unknown): string | null {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return null;
  const parts = value.split("-").map(Number);
  const y = parts[0] ?? 0;
  const m = parts[1] ?? 0;
  const d = parts[2] ?? 0;
  const date = new Date(Date.UTC(y, m - 1, d));
  const real = date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  return real ? value : null;
}

function cleanUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

export function parseFacts(raw: unknown): NodeFact[] {
  if (!Array.isArray(raw)) return [];
  const out: NodeFact[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (out.length >= MAX_FACTS) break;
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const label = cleanText(row.label);
    const value = cleanText(row.value);
    if (!label || !value) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ label, value, asOf: cleanDate(row.as_of), sourceUrl: cleanUrl(row.source_url) });
  }
  return out;
}
