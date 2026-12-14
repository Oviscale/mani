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
