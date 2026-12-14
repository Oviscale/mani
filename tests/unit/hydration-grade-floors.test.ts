import { readFileSync } from "node:fs";
import path from "node:path";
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

/** `sections` sections, `cited` references cited across them, `filler` words a paragraph. */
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

/** Clears every floor of both layers; each test below breaks exactly one thing. */
const layer2 = input({ summary: body(6, 20), references: refs(20), images: 3, facts: 4 });
const layer1 = input({ summary: body(4, 12), references: refs(12), images: 1 });

describe("DEFECT 2 - distinct, well-formed sources, not reference entries", () => {
  it("CONTROL the unbroken fixtures grade layer 2 and layer 1 with nothing missing", () => {
    const two = gradeHydration(layer2);
    expect(two.layer).toBe(2);
    expect(two.distinctSources).toBe(20);
    expect(two.missing).toEqual([]);
    expect(two.missingLayer2).toEqual([]);
    const one = gradeHydration(layer1);
    expect(one.layer).toBe(1);
    expect(one.missing).toEqual([]);
  });

  it("CONTROL twenty copies of one source count as ONE source and grade layer 0", () => {
    // Fails if the floor ever goes back to counting cited entries: twenty entries
    // are cited here, and every other floor of both layers is cleared.
    const copies = Array.from({ length: 20 }, () => refs(1)[0]!);
    const g = gradeHydration({ ...layer2, references: copies });
    expect(g.citedReferences).toBe(20);
    expect(g.distinctSources).toBe(1);
    expect(g.duplicateReferences).toBe(19);
    expect(g.meets.citedReferences).toBe(false);
    expect(g.missing).toEqual(["citedReferences"]);
    expect(g.layer).toBe(0);
  });

  it("CONTROL twenty copies all marked on a single sentence still count as one source", () => {
    const copies = Array.from({ length: 20 }, () => refs(1)[0]!);
    const marks = Array.from({ length: 20 }, (_, i) => `[${i + 1}]`).join("");
    const summary = body(6, 0).replace("A lead paragraph about the subject.", `A lead paragraph about the subject ${marks}.`);
    const g = gradeHydration({ ...layer2, summary, references: copies });
    expect(g.citedReferences).toBe(20);
    expect(g.distinctSources).toBe(1);
    expect(g.layer).toBe(0);
  });

  it("treats host case, a www prefix and title spacing or case as the same source", () => {
    const variants: WikiReference[] = [
      { kind: "web", title: "The Guardian Report", url: "https://example.org/a", publisher: "p", accessed: "2026-12-01" },
      { kind: "web", title: "  the  guardian   REPORT ", url: "https://WWW.Example.org/a?utm=1", publisher: "p", accessed: "2026-12-01" },
      { kind: "web", title: "The Guardian Report", url: "http://www.example.org/other", publisher: "p", accessed: "2026-12-02" },
    ];
    const g = gradeHydration(input({ summary: "Lead [1][2][3].", references: variants }));
    expect(g.citedReferences).toBe(3);
    expect(g.distinctSources).toBe(1);
  });

  it("keeps the same title on two hosts, and two titles on one host, as distinct sources", () => {
    const distinct: WikiReference[] = [
      { kind: "web", title: "History", url: "https://a.example.org/x", publisher: "p", accessed: "2026-12-01" },
      { kind: "web", title: "History", url: "https://b.example.org/x", publisher: "p", accessed: "2026-12-01" },
      { kind: "web", title: "Economy", url: "https://a.example.org/y", publisher: "p", accessed: "2026-12-01" },
    ];
    expect(gradeHydration(input({ summary: "Lead [1][2][3].", references: distinct })).distinctSources).toBe(3);
  });

  const malformed: [string, Partial<WikiReference>][] = [
    ["an empty title", { title: "" }],
    ["a whitespace-only title", { title: "   " }],
    // CHANGED 2026-12-14: no URL alone is no longer malformed. A reference with
    // no link but an author or publisher is an offline source and counts, so the
    // malformed case is now no link AND nothing naming who made it.
    ["no URL and nothing naming the source", { url: null, publisher: null, author: null }],
    ["a URL that is not http or https", { url: "javascript:alert(1)" }],
    ["a URL that does not parse", { url: "not a url" }],
    // CHANGED 2026-12-14. `{ accessed: null }` was in this malformed table and is
    // not malformed any more: an absent date does not stop a titled, linked
    // reference being checkable. It is asserted as COUNTING just below instead.
    ["an access date that is not a date", { accessed: "not a date" }],
    ["an access date that is not a real day", { accessed: "2023-02-30" }],
  ];
  it.each(malformed)("CONTROL references with %s count toward no floor", (_name, over) => {
    const broken = refs(20).map((r) => ({ ...r, ...over }));
    const g = gradeHydration({ ...layer2, references: broken });
    expect(g.citedReferences).toBe(20);
    expect(g.distinctSources).toBe(0);
    expect(g.malformedReferences).toBe(20);
    expect(g.fullyAttributed).toBe(false);
    expect(g.missing).toEqual(["citedReferences"]);
    expect(g.layer).toBe(0);
  });

  // CHANGED 2026-12-14, the other half of the row removed above: the absent date
  // must COUNT, or this relaxation is untested and the 389 undated manifest
  // references silently go back to counting for nothing.
  it("CONTROL references with no access date DO count toward the layer 1 floors", () => {
    const undated = refs(20).map((r) => ({ ...r, accessed: null }));
    const g = gradeHydration({ ...layer2, references: undated });
    expect(g.distinctSources).toBe(20);
    expect(g.malformedReferences).toBe(0);
    expect(g.missing).toEqual([]);
    expect(g.layer).toBe(1);
    expect(g.fullyAttributed).toBe(false);
  });

  it("reports an entry with an empty title, no URL and a non-date as layer 0, not layer 2", () => {
    const junk = Array.from({ length: 20 }, () => ({ kind: "web" as const, title: "", url: null, publisher: "p", accessed: "not a date" }));
    const g = gradeHydration({ ...layer2, references: junk });
    expect(g.layer).toBe(0);
    expect(g.distinctSources).toBe(0);
  });
});

describe("DEFECT 3 - every unmet floor is named in `missing`", () => {
  it("CONTROL words: an entry short only on words names words", () => {
    const g = gradeHydration({ ...layer1, summary: body(4, 12, 48) });
    expect(g.words).toBe(246);
    expect(g.layer).toBe(0);
    expect(g.meets.words).toBe(false);
    expect(g.missing).toEqual(["words"]);
  });

  it("CONTROL sections: an entry short only on sections names sections", () => {
    const g = gradeHydration({ ...layer1, summary: body(3, 12) });
    expect(g.layer).toBe(0);
    expect(g.missing).toEqual(["sections"]);
  });

  it("CONTROL cited references: an entry short only on sources names citedReferences", () => {
    const g = gradeHydration({ ...layer1, summary: body(4, 11) });
    expect(g.layer).toBe(0);
    expect(g.missing).toEqual(["citedReferences"]);
  });

  it("CONTROL image: an entry short only on images names image", () => {
    const g = gradeHydration({ ...layer1, images: 0 });
    expect(g.layer).toBe(0);
    expect(g.missing).toEqual(["image"]);
  });

  it("CONTROL lead: an entry with no lead names lead", () => {
    const noLead = body(4, 12).split("\n\n").slice(1).join("\n\n");
    const g = gradeHydration({ ...layer1, summary: noLead });
    expect(g.layer).toBe(0);
    expect(g.missing).toEqual(["lead"]);
  });

  it("never grades below layer 1 with an empty `missing`", () => {
    const cases = [
      input(),
      { ...layer1, summary: body(4, 12, 48) },
      { ...layer1, summary: body(3, 12) },
      { ...layer1, images: 0 },
      { ...layer1, references: refs(12, { url: null, publisher: null, author: null }) },
    ];
    for (const c of cases) {
      const g = gradeHydration(c);
      expect(g.layer).toBe(0);
      expect(g.missing.length).toBeGreaterThan(0);
    }
  });

  const layer2Breaks: [string, Partial<GradeInput>][] = [
    ["sections", { summary: body(5, 20, 200) }],
    ["citedReferences", { summary: body(6, 19) }],
    ["image", { images: 2 }],
    ["words", { summary: body(6, 20, 100) }],
    ["facts", { facts: 3 }],
    ["attribution", { references: refs(20, { publisher: null }) }],
  ];
  it.each(layer2Breaks)("CONTROL layer 2 %s: the one unmet layer 2 floor is named", (name, over) => {
    const g = gradeHydration({ ...layer2, ...over });
    expect(g.layer).toBe(1);
    expect(g.missing).toEqual([]);
    expect(g.missingLayer2).toEqual([name]);
  });
});

describe("DEFECT 4 - a cut body is reported by the grade", () => {
  it("carries `truncated` through so a caller can act on it", () => {
    const many = Array.from({ length: 130 }, (_, i) => `## H${i}\n\nBody ${i}.`).join("\n\n");
    expect(gradeHydration(input({ summary: `Lead.\n\n${many}` })).truncated).toBe(true);
    expect(gradeHydration(layer1).truncated).toBe(false);
  });
});

describe("DEFECT 1 - the plan states the floors the grader enforces", () => {
  const plan = readFileSync(
    path.resolve(import.meta.dirname, "../../docs/design/HYDRATION-PLAN-GROKIPEDIA-PARITY.md"),
    "utf8",
  );

  /** The floor table in section 6.1: `| Floor | Layer 1 | Layer 2 | Why |`. */
  function planFloor(name: string): { one: string; two: string; why: string } {
    const row = plan.slice(Math.max(plan.indexOf("### 6.1 "), 0)).split("\n").find((line) => line.startsWith(`| ${name} |`));
    if (!row) throw new Error(`the plan has no floor row for "${name}"`);
    const cells = row.split("|").map((c) => c.trim());
    return { one: cells[2] ?? "", two: cells[3] ?? "", why: cells[4] ?? "" };
  }

  it("has a section 6.1 that the code comment can point at", () => {
    expect(plan).toContain("### 6.1 The floors the grader enforces");
  });

  const numeric: [string, "sections" | "citedReferences" | "images" | "words" | "facts"][] = [
    ["Sections", "sections"],
    ["Distinct cited sources", "citedReferences"],
    ["Reviewed images", "images"],
    ["Body words", "words"],
    ["Infobox rows", "facts"],
  ];
  it.each(numeric)("CONTROL the plan's %s row matches LAYER_FLOORS and says why", (name, key) => {
    const row = planFloor(name);
    expect(Number(row.one)).toBe(LAYER_FLOORS[1][key]);
    expect(Number(row.two)).toBe(LAYER_FLOORS[2][key]);
    expect(row.why.length).toBeGreaterThan(20);
  });

  // CHANGED 2026-12-14: the row was named "Publisher on every cited source" and
  // the floor now also requires a real `accessed` date, so the name was false.
  // The Why cell is checked for both words as well as for length: a length-only
  // check passed a Why that said a counted source "already has ... an access
  // date", which stopped being true the moment the date moved to this floor.
  it("CONTROL the plan's attribution row matches LAYER_FLOORS and says why", () => {
    const row = planFloor("Publisher AND access date on every cited source");
    expect(row.one).toBe(LAYER_FLOORS[1].citationsFullyAttributed ? "required" : "not required");
    expect(row.two).toBe(LAYER_FLOORS[2].citationsFullyAttributed ? "required" : "not required");
    expect(row.why.length).toBeGreaterThan(20);
    expect(row.why.toLowerCase()).toContain("publisher");
    expect(row.why.toLowerCase()).toContain("access date");
  });

  it("the grader's comment points at the plan section rather than claiming to quote it", () => {
    const source = readFileSync(path.resolve(import.meta.dirname, "../../src/lib/content/hydration-grade.ts"), "utf8");
    expect(source).toContain("HYDRATION-PLAN-GROKIPEDIA-PARITY.md, section 6.1");
  });
});
