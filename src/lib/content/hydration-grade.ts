// Grades one entry against the hydration floors. Pure, so the whole standard is
// unit-testable and a report cannot flatter itself.
//
// SOURCE OF EVERY NUMBER BELOW: docs/design/HYDRATION-PLAN-GROKIPEDIA-PARITY.md, section 6.1
// ("The floors the grader enforces"). That table is the standard and says why
// each floor sits where it does; LAYER_FLOORS only restates it for the machine.
// tests/unit/hydration-grade-floors.test.ts reads the table and fails if the two
// ever disagree, so change them together or not at all.
//
// The measure that matters is DISTINCT, WELL-FORMED, CITED sources - not the
// length of the reference list and not the number of cited entries. A padded
// list with no inline markers is not evidence, and neither is one source
// entered twenty times: neither may raise an entry's layer. What makes a
// reference well-formed, and what makes two the same source, is defined once in
// ./reference-quality.ts (plan section 5).

import { citationStats, parseNodeBody } from "./node-body.ts";
import { countDistinctSources, isWellFormedReference } from "./reference-quality.ts";
import { isRealIsoDate } from "./iso-date.ts";
import type { WikiReference } from "@/lib/graph/shape";

export type GradeInput = {
  slug: string;
  summary: string | null | undefined;
  references: readonly WikiReference[];
  /** Count of reviewed, publishable images on the entry, lead image included. */
  images: number;
  /** Count of validated infobox rows. */
  facts: number;
};

export type LayerFloor = {
  sections: number;
  /** Distinct, well-formed sources that an inline marker points at. */
  citedReferences: number;
  images: number;
  words: number;
  facts: number;
  /** Every cited reference must be well-formed and carry BOTH a publisher and a real `accessed` date. */
  citationsFullyAttributed: boolean;
};

/** The name each floor is reported under in `missing` and `missingLayer2`. */
export type FloorName = "lead" | "sections" | "citedReferences" | "image" | "words" | "facts" | "attribution";

export type Grade = {
  slug: string;
  layer: 0 | 1 | 2;
  words: number;
  sections: number;
  totalReferences: number;
  /** Reference ENTRIES an inline marker points at. Reported, never graded on. */
  citedReferences: number;
  /** Distinct, well-formed sources among the cited entries. Every floor uses this. */
  distinctSources: number;
  /** Cited entries that are not well-formed, and so count toward no floor. */
  malformedReferences: number;
  /** Cited, well-formed entries that repeat a source already counted. */
  duplicateReferences: number;
  images: number;
  facts: number;
  fullyAttributed: boolean;
  /** Bracketed `[n]` markers that match no reference: kept as text, worth a warning. */
  unresolvedMarkers: number;
  /** True when the body held more sections than the parser keeps and the rest was dropped. */
  truncated: boolean;
  meets: { lead: boolean; sections: boolean; citedReferences: boolean; image: boolean; words: boolean };
  /** Every layer 1 floor not yet met. Empty exactly when the entry is at layer 1 or above. */
  missing: FloorName[];
  /** Every layer 2 floor not yet met. Empty, with `missing` empty, exactly at layer 2. */
  missingLayer2: FloorName[];
};

// Restates plan section 6.1. Do not edit a number here without editing that table.
export const LAYER_FLOORS: Record<1 | 2, LayerFloor> = {
  1: { sections: 4, citedReferences: 12, images: 1, words: 250, facts: 0, citationsFullyAttributed: false },
  2: { sections: 6, citedReferences: 20, images: 3, words: 900, facts: 4, citationsFullyAttributed: true },
};

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function gradeHydration(input: GradeInput): Grade {
  const refs = Array.isArray(input.references) ? input.references : [];
  const body = parseNodeBody(input.summary, refs);
  const stats = citationStats(body, refs);

  const words =
    body.lead.reduce((n, p) => n + countWords(p.text), 0) +
    body.sections.reduce((n, s) => n + s.paragraphs.reduce((m, p) => m + countWords(p.text), 0), 0);

  // Only a reference an inline marker points at can count, and then only as a
  // distinct, well-formed source.
  const cited = [...stats.firstAnchor.keys()].map((n) => refs[n - 1]);
  const sources = countDistinctSources(cited);
  // Layer 2 attribution claims a reader can see WHO published a source and WHEN
  // it was seen, so it needs both, even though neither is needed for the source
  // to count at all. An undated reference therefore stops an entry at layer 1.
  const fullyAttributed =
    cited.length > 0 &&
    cited.every(
      (ref) =>
        isWellFormedReference(ref) &&
        typeof ref.publisher === "string" &&
        ref.publisher.trim() !== "" &&
        isRealIsoDate(ref.accessed),
    );

  const sections = body.sections.length;
  const hasLead = body.lead.length > 0;

  // One list of checks serves both layers, so a floor that holds an entry back
  // can never be left out of the report that explains why.
  const unmet = (floor: LayerFloor): FloorName[] => {
    const out: FloorName[] = [];
    if (!hasLead) out.push("lead");
    if (sections < floor.sections) out.push("sections");
    if (sources.distinct < floor.citedReferences) out.push("citedReferences");
    if (input.images < floor.images) out.push("image");
    if (words < floor.words) out.push("words");
    if (input.facts < floor.facts) out.push("facts");
    if (floor.citationsFullyAttributed && !fullyAttributed) out.push("attribution");
    return out;
  };

  const missing = unmet(LAYER_FLOORS[1]);
  const missingLayer2 = unmet(LAYER_FLOORS[2]);
  const layer: 0 | 1 | 2 = missing.length > 0 ? 0 : missingLayer2.length > 0 ? 1 : 2;

  return {
    slug: input.slug,
    layer,
    words,
    sections,
    totalReferences: stats.total,
    citedReferences: stats.cited,
    distinctSources: sources.distinct,
    malformedReferences: sources.malformed,
    duplicateReferences: sources.duplicates,
    images: input.images,
    facts: input.facts,
    fullyAttributed,
    unresolvedMarkers: body.unresolvedMarkers,
    truncated: body.truncated,
    meets: {
      lead: !missing.includes("lead"),
      sections: !missing.includes("sections"),
      citedReferences: !missing.includes("citedReferences"),
      image: !missing.includes("image"),
      words: !missing.includes("words"),
    },
    missing,
    missingLayer2,
  };
}
