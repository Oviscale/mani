// Grades one entry against the hydration floors in
// docs/design/HYDRATION-PLAN-GROKIPEDIA-PARITY.md. Pure, so the whole standard
// is unit-testable and a report cannot flatter itself.
//
// The measure that matters is CITED references, not the length of the reference
// list: a padded list with no inline markers is not evidence, and must never
// raise an entry's layer.

import { citationStats, parseNodeBody } from "./node-body.ts";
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
  citedReferences: number;
  images: number;
  words: number;
  facts: number;
  /** Every cited reference must carry a publisher and an access date. */
  citationsFullyAttributed: boolean;
};

export type Grade = {
  slug: string;
  layer: 0 | 1 | 2;
  words: number;
  sections: number;
  totalReferences: number;
  citedReferences: number;
  images: number;
  facts: number;
  fullyAttributed: boolean;
  /** Bracketed `[n]` markers that match no reference: kept as text, worth a warning. */
  unresolvedMarkers: number;
  meets: { lead: boolean; sections: boolean; citedReferences: boolean; image: boolean };
  /** The names of the layer 1 floors not yet met. */
  missing: string[];
};

export const LAYER_FLOORS: Record<1 | 2, LayerFloor> = {
  // Layer 1: a real article. A lead, four sections, twelve cited references and
  // one reviewed image.
  1: { sections: 4, citedReferences: 12, images: 1, words: 250, facts: 0, citationsFullyAttributed: false },
  // Layer 2: depth and full attribution. Every cited reference carries a
  // publisher and the date it was read, and the entry carries a typed infobox.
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

  // Only a reference an inline marker points at counts, and it counts as fully
  // attributed only with both a publisher and an access date.
  const citedIndices = [...stats.firstAnchor.keys()];
  const fullyAttributed =
    citedIndices.length > 0 &&
    citedIndices.every((n) => {
      const ref = refs[n - 1];
      return !!ref && !!ref.publisher && !!ref.accessed;
    });

  const sections = body.sections.length;
  const meets = {
    lead: body.lead.length > 0,
    sections: sections >= LAYER_FLOORS[1].sections,
    citedReferences: stats.cited >= LAYER_FLOORS[1].citedReferences,
    image: input.images >= LAYER_FLOORS[1].images,
  };

  const missing = Object.entries(meets)
    .filter(([, ok]) => !ok)
    .map(([name]) => name);

  const atLayer = (floor: LayerFloor): boolean =>
    body.lead.length > 0 &&
    sections >= floor.sections &&
    stats.cited >= floor.citedReferences &&
    input.images >= floor.images &&
    words >= floor.words &&
    input.facts >= floor.facts &&
    (!floor.citationsFullyAttributed || fullyAttributed);

  const layer: 0 | 1 | 2 = atLayer(LAYER_FLOORS[2]) ? 2 : atLayer(LAYER_FLOORS[1]) ? 1 : 0;

  return {
    slug: input.slug,
    layer,
    words,
    sections,
    totalReferences: stats.total,
    citedReferences: stats.cited,
    images: input.images,
    facts: input.facts,
    fullyAttributed,
    unresolvedMarkers: body.unresolvedMarkers,
    meets,
    missing,
  };
}
