// The typed infobox. Pure: validation only, no DB and no React, so every
// rejection rule is unit-testable.
//
// Facts live in `entities.facts` as a JSON array of
// { label, value, as_of?, source_url? }. A fact is rendered only if it passes
// every rule here. A row that fails ANY rule is rejected whole and reported with
// its label and the reason: a row is never kept with its bad field quietly
// blanked, because a figure shown without the date or source it was stored with
// reads as better evidenced than it is.

import { isRealIsoDate } from "./iso-date.ts";

/** A validated infobox row, ready to render. */
export type NodeFact = {
  label: string;
  value: string;
  /** The date a volatile figure was true, YYYY-MM-DD, or null when none was given. */
  asOf: string | null;
  /** The page the figure was read from, http(s) only, or null when none was given. */
  sourceUrl: string | null;
};

/** One rejected row: where it sat, a printable form of its label, and why. */
export type FactRejection = { index: number; label: string; reason: string };

export type FactValidation = { facts: NodeFact[]; rejected: FactRejection[] };

/** More rows than this is malformed data, not an infobox. */
const MAX_FACTS = 40;
const MAX_LEN = 200;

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

/** Line breaks, tabs and every other control character, including the Unicode line separators. */
function isControl(cp: number): boolean {
  return cp <= 0x1f || (cp >= 0x7f && cp <= 0x9f) || cp === 0x2028 || cp === 0x2029;
}

/**
 * Characters that change how the text beside them is displayed without showing
 * themselves: the direction marks, embeddings, overrides and isolates, and the
 * zero-width space, word joiner and byte-order mark. An override can make
 * "exe.txt" read as "txt.exe"; none of them belongs in a one-line fact.
 */
function isInvisibleOrDirectional(cp: number): boolean {
  return (
    cp === 0x061c ||
    cp === 0x200b ||
    cp === 0x200e ||
    cp === 0x200f ||
    (cp >= 0x202a && cp <= 0x202e) ||
    cp === 0x2060 ||
    (cp >= 0x2066 && cp <= 0x2069) ||
    cp === 0xfeff
  );
}

/** A label that is safe to print in a log line, whatever was sent. */
function printable(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "(no label)";
  let out = "";
  for (const ch of value.trim()) {
    const cp = ch.codePointAt(0) ?? 0;
    out += isControl(cp) || isInvisibleOrDirectional(cp) ? `[U+${cp.toString(16).toUpperCase().padStart(4, "0")}]` : ch;
  }
  return out.length > 80 ? `${out.slice(0, 80)}...` : out;
}

/** The trimmed text, or the reason it cannot be shown. */
function checkText(field: "label" | "value", value: unknown): { text: string } | { reason: string } {
  if (typeof value !== "string" || !value.trim()) return { reason: `${field} is missing or empty` };
  const text = value.trim();
  if (text.length > MAX_LEN) return { reason: `${field} is longer than ${MAX_LEN} characters` };
  // Angle brackets never belong in a fact, and refusing them keeps any markup
  // out of the page even if a renderer were later changed to trust this string.
  if (/[<>]/.test(text)) return { reason: `${field} contains an angle bracket` };
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (isControl(cp)) return { reason: `${field} contains a line break or control character` };
    if (isInvisibleOrDirectional(cp)) return { reason: `${field} contains a direction-override or invisible character` };
  }
  return { text };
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

/**
 * Validate infobox rows. Every input row ends up in exactly one of `facts` or
 * `rejected`, so a caller can always account for what it was given.
 */
export function validateFacts(raw: unknown): FactValidation {
  const facts: NodeFact[] = [];
  const rejected: FactRejection[] = [];
  if (!Array.isArray(raw)) return { facts, rejected };
  const seen = new Set<string>();
  raw.forEach((item: unknown, index: number) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      rejected.push({ index, label: "(no label)", reason: "row is not an object" });
      return;
    }
    const row = item as Record<string, unknown>;
    const reject = (reason: string) => rejected.push({ index, label: printable(row.label), reason });

    const label = checkText("label", row.label);
    if ("reason" in label) return void reject(label.reason);
    const value = checkText("value", row.value);
    if ("reason" in value) return void reject(value.reason);

    // An optional field is optional only by being absent. One that is present
    // and wrong rejects the row; it is never dropped to leave the rest standing.
    let asOf: string | null = null;
    if (row.as_of != null) {
      if (!isRealIsoDate(row.as_of)) return void reject("as_of is not a real YYYY-MM-DD date");
      asOf = row.as_of;
    }
    let sourceUrl: string | null = null;
    if (row.source_url != null) {
      sourceUrl = cleanUrl(row.source_url);
      if (!sourceUrl) return void reject("source_url is not an http(s) link without credentials");
    }

    const key = label.text.toLowerCase();
    if (seen.has(key)) return void reject("duplicate label, the first row with this label is kept");
    if (facts.length >= MAX_FACTS) return void reject(`over the ${MAX_FACTS}-row cap`);
    seen.add(key);
    facts.push({ label: label.text, value: value.text, asOf, sourceUrl });
  });
  return { facts, rejected };
}

/** The rows that may be rendered. Use `validateFacts` when the rejections matter. */
export function parseFacts(raw: unknown): NodeFact[] {
  return validateFacts(raw).facts;
}
