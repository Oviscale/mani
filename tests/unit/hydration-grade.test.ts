import { describe, expect, it } from "vitest";
import { gradeHydration, LAYER_FLOORS, type GradeInput } from "@/lib/content/hydration-grade";
import type { WikiReference } from "@/lib/graph/shape";

function refs(n: number, over: Partial<WikiReference> = {}): WikiReference[] {
  return Array.from({ length: n }, (_, i) => ({
    kind: "web" as const,
    title: `Source ${i + 1}`,
    url: `https://example.org/${i + 1}`,
    publisher: "example.org",
    accessed: "2026-12-01",
    ...over,
  }));
}

/**
 * A body with `sections` sections and exactly `cited` distinct references cited,
 * spread across those sections. `filler` words per paragraph let a fixture clear
 * the word floor instead of the test pretending prose is shorter than it is.
 */
function body(sections: number, cited: number, filler = 150): string {
  const words = Array.from({ length: filler }, (_, i) => `word${i}`).join(" ");
  const buckets: string[][] = Array.from({ length: Math.max(sections, 1) }, () => []);
  for (let n = 1; n <= cited; n += 1) buckets[(n - 1) % buckets.length]!.push(`[${n}]`);
  const lead = `A lead paragraph about the subject. ${words}.`;
  const parts = Array.from({ length: sections }, (_, i) => {
    return `## Section ${i + 1}\n\n${words} ${buckets[i]!.join("")}.`;
  });
  return [lead, ...parts].join("\n\n");
}

function input(over: Partial<GradeInput> = {}): GradeInput {
  return { slug: "x", summary: null, references: [], images: 0, facts: 0, ...over };
}

describe("gradeHydration", () => {
  it("grades an empty entry as layer 0 with every floor unmet", () => {
    const g = gradeHydration(input());
    expect(g.layer).toBe(0);
    expect(g.meets.lead).toBe(false);
    expect(g.meets.sections).toBe(false);
    expect(g.meets.citedReferences).toBe(false);
    expect(g.meets.image).toBe(false);
  });

  it("counts sections, cited references and words from the real body", () => {
    const g = gradeHydration(input({ summary: body(4, 5), references: refs(5), images: 1 }));
    expect(g.sections).toBe(4);
    expect(g.citedReferences).toBe(5);
    expect(g.totalReferences).toBe(5);
    expect(g.words).toBeGreaterThan(0);
  });

  it("reaches layer 1 only when every layer 1 floor is met", () => {
    const full = input({ summary: body(4, 12), references: refs(12), images: 1 });
    expect(gradeHydration(full).layer).toBe(1);
    expect(gradeHydration({ ...full, images: 0 }).layer).toBe(0);
    expect(gradeHydration({ ...full, references: refs(11), summary: body(4, 11) }).layer).toBe(0);
    expect(gradeHydration({ ...full, summary: body(3, 12) }).layer).toBe(0);
  });

  it("counts only references a marker actually points at, not the length of the list", () => {
    const g = gradeHydration(input({ summary: body(4, 2), references: refs(40), images: 1 }));
    expect(g.totalReferences).toBe(40);
    expect(g.citedReferences).toBe(2);
    expect(g.meets.citedReferences).toBe(false);
    expect(g.layer).toBe(0);
  });

  it("names every unmet floor, so a report says what to fix", () => {
    const g = gradeHydration(input({ summary: body(1, 1), references: refs(1) }));
    expect(g.missing).toContain("sections");
    expect(g.missing).toContain("citedReferences");
    expect(g.missing).toContain("image");
    expect(g.missing).not.toContain("lead");
  });

  // CHANGED 2026-12-14, twice in one day. It first asserted that an undated
  // reference reached layer 1 and lost only layer 2; it was then changed to
  // expect layer 0, on the reading that no date means not well-formed. That
  // reading disqualified 389 of 476 manifest references and put "0 distinct
  // sources" on about 300 live pages, so the original split is restored and
  // asserted directly: the date gates layer 2 attribution, not counting.
  it("requires a publisher AND an access date for layer 2, but neither to count as a source", () => {
    const withBoth = input({ summary: body(6, 20), references: refs(20), images: 3, facts: 5 });
    expect(gradeHydration(withBoth).layer).toBe(2);
    const noPublisher = gradeHydration({ ...withBoth, references: refs(20, { publisher: null }) });
    expect(noPublisher.layer).toBe(1);
    expect(noPublisher.missingLayer2).toEqual(["attribution"]);
    const noAccessed = gradeHydration({ ...withBoth, references: refs(20, { accessed: null }) });
    expect(noAccessed.citedReferences).toBe(20);
    expect(noAccessed.distinctSources).toBe(20);
    expect(noAccessed.malformedReferences).toBe(0);
    expect(noAccessed.missing).toEqual([]);
    expect(noAccessed.layer).toBe(1);
    expect(noAccessed.missingLayer2).toEqual(["attribution"]);
    // CONTROL a date that IS stated and is wrong is still malformed.
    const badDate = gradeHydration({ ...withBoth, references: refs(20, { accessed: "2023-02-30" }) });
    expect(badDate.distinctSources).toBe(0);
    expect(badDate.layer).toBe(0);
  });

  // The fixture clears EVERY other floor of both layers - lead, six sections, over
  // 900 words, nine images, nine facts, 400 fully attributed references - so the
  // only thing that can hold it at layer 0 is counting cited references rather
  // than the length of the list. The old fixture was flat prose, which the
  // sections floor stopped first, so the citation count was never exercised.
  it("CONTROL a padded reference list with no markers never raises the layer", () => {
    const padded = input({ summary: body(6, 0), references: refs(400), images: 9, facts: 9 });
    const g = gradeHydration(padded);
    expect(g.sections).toBe(6);
    expect(g.words).toBeGreaterThanOrEqual(LAYER_FLOORS[2].words);
    expect(g.totalReferences).toBe(400);
    expect(g.citedReferences).toBe(0);
    expect(g.missing).toEqual(["citedReferences"]);
    expect(g.layer).toBe(0);
    // The same entry with the markers written in does reach layer 2, so the
    // fixture is one change away from passing: only the citations are missing.
    expect(gradeHydration({ ...padded, summary: body(6, 20) }).layer).toBe(2);
  });

  it("reports the count of bracketed markers that resolve to no reference", () => {
    const g = gradeHydration(input({ summary: "Founded [1990] and grew [1]. Also [7].", references: refs(1) }));
    expect(g.unresolvedMarkers).toBe(2);
    expect(g.citedReferences).toBe(1);
  });

  it("CONTROL a body of headings with no text scores zero sections", () => {
    const g = gradeHydration(input({ summary: "## A\n\n## B\n\n## C\n\n## D", references: refs(12), images: 1 }));
    expect(g.sections).toBe(0);
    expect(g.layer).toBe(0);
  });
});

describe("MUTATION GAPS - floors a mutation run found unguarded", () => {
  const layer1 = input({ summary: body(4, 12), references: refs(12), images: 1 });

  it("holds an entry at layer 0 when it meets every floor except the word count", () => {
    // 6 lead words plus five paragraphs of 48: 246 words, four short of the floor.
    const short = gradeHydration({ ...layer1, summary: body(4, 12, 48) });
    expect(short.words).toBe(246);
    expect(short.layer).toBe(0);
    const enough = gradeHydration({ ...layer1, summary: body(4, 12, 49) });
    expect(enough.words).toBe(251);
    expect(enough.layer).toBe(1);
    expect(LAYER_FLOORS[1].words).toBe(250);
  });

  it("holds an entry with sections but no lead at layer 0, and names the lead as missing", () => {
    const noLead = body(4, 12).split("\n\n").slice(1).join("\n\n");
    const g = gradeHydration({ ...layer1, summary: noLead });
    expect(g.sections).toBe(4);
    expect(g.citedReferences).toBe(12);
    expect(g.layer).toBe(0);
    expect(g.missing).toEqual(["lead"]);
  });

  it("holds an entry at layer 1 when only the infobox floor of layer 2 is unmet", () => {
    const layer2 = input({ summary: body(6, 20), references: refs(20), images: 3, facts: 4 });
    expect(gradeHydration(layer2).layer).toBe(2);
    expect(gradeHydration({ ...layer2, facts: 3 }).layer).toBe(1);
  });

  it("never reports an entry with no cited reference as fully attributed", () => {
    const g = gradeHydration(input({ summary: "Plain prose with no markers.", references: refs(3) }));
    expect(g.citedReferences).toBe(0);
    expect(g.fullyAttributed).toBe(false);
  });
});

describe("LAYER_FLOORS", () => {
  it("states the floors in the plan: 4 sections, 12 cited references, 1 image", () => {
    expect(LAYER_FLOORS[1].sections).toBe(4);
    expect(LAYER_FLOORS[1].citedReferences).toBe(12);
    expect(LAYER_FLOORS[1].images).toBe(1);
  });

  it("CONTROL each layer's floor is at least as demanding as the one below", () => {
    expect(LAYER_FLOORS[2].sections).toBeGreaterThanOrEqual(LAYER_FLOORS[1].sections);
    expect(LAYER_FLOORS[2].citedReferences).toBeGreaterThanOrEqual(LAYER_FLOORS[1].citedReferences);
    expect(LAYER_FLOORS[2].images).toBeGreaterThanOrEqual(LAYER_FLOORS[1].images);
  });
});
