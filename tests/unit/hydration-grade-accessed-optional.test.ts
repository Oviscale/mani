// Where the accessed date does and does not matter to the grade.
//
// It is NOT a condition of counting as a source, so an undated reference lifts
// an entry to layer 1 (14 December 2026 fix; before it, 389 of 476 manifest
// references counted for nothing and ~300 live pages read "0 distinct sources").
// It IS a condition of layer 2 attribution, which claims a reader can check who
// published a thing and when it was seen. So an undated entry stops at layer 1.
//
// The standard is docs/design/HYDRATION-PLAN-GROKIPEDIA-PARITY.md, sections 5 and 6.1.

import { describe, expect, it } from "vitest";
import { gradeHydration, type GradeInput } from "@/lib/content/hydration-grade";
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

function body(sections: number, cited: number, filler = 150): string {
  const words = Array.from({ length: filler }, (_, i) => `word${i}`).join(" ");
  const buckets: string[][] = Array.from({ length: Math.max(sections, 1) }, () => []);
  for (let n = 1; n <= cited; n += 1) buckets[(n - 1) % buckets.length]!.push(`[${n}]`);
  const lead = `A lead paragraph about the subject. ${words}.`;
  const parts = Array.from({ length: sections }, (_, i) => `## Section ${i + 1}\n\n${words} ${buckets[i]!.join("")}.`);
  return [lead, ...parts].join("\n\n");
}

function input(over: Partial<GradeInput> = {}): GradeInput {
  return { slug: "x", summary: null, references: [], images: 0, facts: 0, ...over };
}

/** Clears every floor of both layers when its references are good. */
const layer2 = input({ summary: body(6, 20), references: refs(20), images: 3, facts: 5 });

describe("the accessed date and the layer", () => {
  it("BASELINE a fully dated entry reaches layer 2", () => {
    const g = gradeHydration(layer2);
    expect(g.layer).toBe(2);
    expect(g.distinctSources).toBe(20);
    expect(g.fullyAttributed).toBe(true);
  });

  it("undated references still count as sources and still reach layer 1", () => {
    const g = gradeHydration({ ...layer2, references: refs(20, { accessed: null }) });
    expect(g.distinctSources).toBe(20);
    expect(g.malformedReferences).toBe(0);
    expect(g.missing).toEqual([]);
    expect(g.layer).toBe(1);
  });

  it("CONTROL an undated entry is held at layer 1 by attribution alone", () => {
    const g = gradeHydration({ ...layer2, references: refs(20, { accessed: null }) });
    expect(g.fullyAttributed).toBe(false);
    expect(g.missingLayer2).toEqual(["attribution"]);
  });

  it("CONTROL a missing publisher also holds attribution, dated or not", () => {
    const g = gradeHydration({ ...layer2, references: refs(20, { publisher: null }) });
    expect(g.layer).toBe(1);
    expect(g.missingLayer2).toEqual(["attribution"]);
  });

  // MIXED FIXTURE. Every other test here makes all 20 references alike, so
  // `cited.every(...)` and `cited.some(...)` cannot be told apart by any of them
  // and the attribution rule is unguarded. One undated reference among 19 dated
  // ones must be enough to hold the entry at layer 1.
  it("CONTROL one undated reference among nineteen dated ones still holds layer 1", () => {
    const mixed = refs(20);
    mixed[7] = { ...mixed[7]!, accessed: null } as WikiReference;
    const g = gradeHydration({ ...layer2, references: mixed });
    expect(g.distinctSources).toBe(20);
    expect(g.malformedReferences).toBe(0);
    expect(g.missing).toEqual([]);
    expect(g.fullyAttributed).toBe(false);
    expect(g.missingLayer2).toEqual(["attribution"]);
    expect(g.layer).toBe(1);
  });

  it("CONTROL one reference with no publisher among nineteen with one holds layer 1", () => {
    const mixed = refs(20);
    mixed[13] = { ...mixed[13]!, publisher: null } as WikiReference;
    const g = gradeHydration({ ...layer2, references: mixed });
    expect(g.fullyAttributed).toBe(false);
    expect(g.layer).toBe(1);
  });

  // An empty or whitespace `accessed` is absent for counting, so it must NOT be
  // mistaken for a stated date at the attribution floor either. This separates
  // `isRealIsoDate(ref.accessed)` from a bare `ref.accessed != null`.
  it.each([[""], ["   "]])(
    "CONTROL an empty accessed value (%j) counts as a source but never satisfies attribution",
    (accessed) => {
      const g = gradeHydration({ ...layer2, references: refs(20, { accessed }) });
      expect(g.distinctSources).toBe(20);
      expect(g.malformedReferences).toBe(0);
      expect(g.fullyAttributed).toBe(false);
      expect(g.missingLayer2).toEqual(["attribution"]);
      expect(g.layer).toBe(1);
    },
  );

  // The relaxation must not reach a date that IS stated and is wrong: those
  // references are malformed, count for nothing, and drop the entry to layer 0.
  it.each([["not a date"], ["2023-02-30"], ["2023-6-5"]])(
    "CONTROL a stated but bad accessed date (%s) still drops the entry to layer 0",
    (accessed) => {
      const g = gradeHydration({ ...layer2, references: refs(20, { accessed }) });
      expect(g.distinctSources).toBe(0);
      expect(g.malformedReferences).toBe(20);
      expect(g.missing).toEqual(["citedReferences"]);
      expect(g.layer).toBe(0);
    },
  );
});
