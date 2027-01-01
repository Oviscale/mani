// The worklist decides which entities get fetched at all, and it decided with
// `refs.length <= 1` and `len < 600`. Neither bears any relation to the layer-1
// floors, so six entities with a correct Wikipedia title - Alan Turing, Factory
// Records, Joy Division, New Order, the Manchester Baby and Tony Wilson - were
// marked as needing nothing and excluded from every fetch, while grading as
// layer 0. The need model now comes from the grade itself.
import { describe, expect, it } from "vitest";
import { gradeHydration } from "../../../src/lib/content/hydration-grade";
import { anyNeed, needFor } from "../../../scripts/hydrate/worklist-need.mjs";

// Distinct SOURCES, not distinct urls: twelve pages on one host count as one
// publisher's account of a subject, which is what the floor exists to prevent.
const ref = (n: number) => ({
  kind: "web" as const, title: `Source ${n}`, url: `https://example${n}.org/page`,
  publisher: `Example ${n}`, accessed: "2027-01-01",
});
const grade = (input: { summary: string; refs: number; images: number }) => gradeHydration({
  slug: "x", summary: input.summary,
  references: Array.from({ length: input.refs }, (_, i) => ref(i)),
  images: input.images, facts: 0,
});

const thin = { summary: `${"word ".repeat(130)}[1] and [2].`, refs: 2, images: 1 };

describe("needFor", () => {
  // The exact shape that slipped through: two references and a summary over 600
  // characters. The old model called that done.
  it("still needs cited references when a row has two references and a long summary", () => {
    const need = needFor(grade(thin));
    expect(need.citedReferences).toBe(true);
    expect(anyNeed(need)).toBe(true);
  });

  it("needs an image when the row has none", () => {
    expect(needFor(grade({ ...thin, images: 0 })).image).toBe(true);
  });

  it("needs words when the summary is short", () => {
    expect(needFor(grade({ summary: "Eight words is nowhere near the floor at all.", refs: 2, images: 1 })).words).toBe(true);
  });

  it("names the four things the fetch can do something about, and nothing else", () => {
    expect(Object.keys(needFor(grade(thin))).sort()).toEqual(["citedReferences", "image", "sections", "words"]);
  });
});

describe("anyNeed", () => {
  it("is false only when nothing is needed", () => {
    expect(anyNeed({ image: false, citedReferences: false, sections: false, words: false })).toBe(false);
    expect(anyNeed({ image: false, citedReferences: true, sections: false, words: false })).toBe(true);
  });

  // The control that would have caught the original defect: an entity graded
  // below layer 1 must always need at least one thing, or it is silently
  // excluded from hydration for ever.
  it("is true for every row that grades below layer 1", () => {
    const rows = [
      { summary: "", refs: 0, images: 0 },
      thin,
      { summary: `${"word ".repeat(300)}[1].`, refs: 11, images: 1 },
      { summary: `${"word ".repeat(300)}[1].`, refs: 20, images: 0 },
    ];
    for (const row of rows) {
      const g = grade(row);
      expect(g.layer, JSON.stringify(row)).toBeLessThan(1);
      expect(anyNeed(needFor(g)), JSON.stringify(row)).toBe(true);
    }
  });

  // And the other direction, so the rule is not half a rule: a row that meets
  // every layer-1 floor must need nothing, or the fetch never stops.
  it("is false for a row that meets every layer-1 floor", () => {
    const body = [
      // A lead paragraph before the first heading, which the grade requires.
      `${"word ".repeat(30)}[1].`,
      "## One", `${"word ".repeat(70)}[1][2][3].`,
      "## Two", `${"word ".repeat(70)}[4][5][6].`,
      "## Three", `${"word ".repeat(70)}[7][8][9].`,
      "## Four", `${"word ".repeat(70)}[10][11][12].`,
    ].join("\n\n");
    const g = grade({ summary: body, refs: 12, images: 1 });
    expect(g.layer).toBeGreaterThanOrEqual(1);
    expect(anyNeed(needFor(g))).toBe(false);
  });
});

// An entity already at layer 1 needs nothing for layer 1 and still has work to
// do. Six real rows sit exactly there - Alan Turing, Factory Records, Joy
// Division, New Order, the Manchester Baby and Tony Wilson - and reading their
// empty layer-1 need as "excluded from the fetch" was wrong.
describe("the layer-2 target", () => {
  const atLayerOne = gradeHydration({
    slug: "x",
    summary: [
      `${"word ".repeat(30)}[1].`,
      "## One", `${"word ".repeat(70)}[1][2][3].`,
      "## Two", `${"word ".repeat(70)}[4][5][6].`,
      "## Three", `${"word ".repeat(70)}[7][8][9].`,
      "## Four", `${"word ".repeat(70)}[10][11][12].`,
    ].join("\n\n"),
    references: Array.from({ length: 12 }, (_, i) => ref(i)),
    images: 1, facts: 0,
  });

  it("reports nothing needed for layer 1", () => {
    expect(atLayerOne.layer).toBe(1);
    expect(anyNeed(needFor(atLayerOne))).toBe(false);
  });

  it("reports the deeper floors still unmet for layer 2", () => {
    const need = needFor(atLayerOne, 2);
    expect(need.citedReferences).toBe(true);
    expect(need.sections).toBe(true);
    expect(need.words).toBe(true);
    expect(need.image).toBe(true);
    expect(anyNeed(need)).toBe(true);
  });

  it("reads the layer-2 list, not the layer-1 one", () => {
    const fake = { missing: [], missingLayer2: ["words"] };
    expect(needFor(fake, 2).words).toBe(true);
    expect(needFor(fake, 1).words).toBe(false);
  });
});
