import { describe, expect, it } from "vitest";
import { parseNodeBody, citationStats, type BodySection } from "@/lib/content/node-body";
import type { WikiReference } from "@/lib/graph/shape";

function ref(over: Partial<WikiReference> = {}): WikiReference {
  return { kind: "web", title: "A source", url: "https://example.org/a", ...over };
}

describe("parseNodeBody - lead and sections", () => {
  it("returns an empty body for null, undefined and blank input", () => {
    for (const input of [null, undefined, "", "   \n\n  "]) {
      const body = parseNodeBody(input, []);
      expect(body.lead).toEqual([]);
      expect(body.sections).toEqual([]);
      expect(body.isEmpty).toBe(true);
    }
  });

  it("treats text before the first heading as the lead, not a section", () => {
    const body = parseNodeBody("First para.\n\nSecond para.", []);
    expect(body.lead.map((p) => p.text)).toEqual(["First para.", "Second para."]);
    expect(body.sections).toEqual([]);
    expect(body.isEmpty).toBe(false);
  });

  it("splits ## headings into sections with slugged ids", () => {
    const body = parseNodeBody("Lead.\n\n## History\n\nIt began.\n\n## Economy\n\nIt traded.", []);
    expect(body.lead.map((p) => p.text)).toEqual(["Lead."]);
    expect(body.sections.map((s) => [s.level, s.heading, s.id])).toEqual([
      [2, "History", "s-history"],
      [2, "Economy", "s-economy"],
    ]);
    expect(body.sections[0]!.paragraphs.map((p) => p.text)).toEqual(["It began."]);
  });

  it("records ### headings as level 3 sections in document order", () => {
    const body = parseNodeBody("## History\n\nA.\n\n### Roman era\n\nB.\n\n## Economy\n\nC.", []);
    expect(body.sections.map((s) => [s.level, s.heading])).toEqual([
      [2, "History"],
      [3, "Roman era"],
      [2, "Economy"],
    ]);
  });

  it("gives two sections with the same heading distinct ids", () => {
    const body = parseNodeBody("## Notes\n\nA.\n\n## Notes\n\nB.", []);
    const ids = body.sections.map((s) => s.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("drops a heading that has no body text, rather than rendering an empty section", () => {
    const body = parseNodeBody("## History\n\n## Economy\n\nIt traded.", []);
    expect(body.sections.map((s) => s.heading)).toEqual(["Economy"]);
  });
});

describe("parseNodeBody - inline citations", () => {
  const refs = [ref({ title: "One" }), ref({ title: "Two" }), ref({ title: "Three" })];

  it("resolves a [n] marker to the one-based reference and keeps the surrounding text", () => {
    const body = parseNodeBody("Manchester is a city [1] in England [3].", refs);
    const p = body.lead[0]!;
    expect(p.text).toBe("Manchester is a city in England.");
    expect(p.runs.map((r) => (r.kind === "cite" ? `#${r.index}` : r.text))).toEqual([
      "Manchester is a city",
      "#1",
      " in England",
      "#3",
      ".",
    ]);
  });

  // Spec change, 13 Dec 2026: an out-of-range marker used to be DELETED. That also
  // deleted a bracketed year or note number the author wrote on purpose, which is
  // lost content. It is now kept as literal text, never linked, and counted so the
  // hydration script can warn before the entry is written.
  it("keeps a marker whose reference does not exist as literal text, never as a link, and counts it", () => {
    const body = parseNodeBody("A claim [9].", refs);
    expect(body.lead[0]!.text).toBe("A claim [9].");
    expect(body.lead[0]!.runs).toEqual([{ kind: "text", text: "A claim [9]." }]);
    expect(body.unresolvedMarkers).toBe(1);
  });

  it("keeps a bracketed year in prose beside a real citation", () => {
    const body = parseNodeBody("Founded [1990] and grew [1].", refs);
    const p = body.lead[0]!;
    expect(p.text).toBe("Founded [1990] and grew.");
    expect(p.runs.map((r) => (r.kind === "cite" ? `#${r.index}` : r.text))).toEqual(["Founded [1990] and grew", "#1", "."]);
    expect(body.unresolvedMarkers).toBe(1);
  });

  it("CONTROL reports zero unresolved markers when every marker resolves", () => {
    expect(parseNodeBody("A [1]. B [3].", refs).unresolvedMarkers).toBe(0);
    expect(parseNodeBody(null, refs).unresolvedMarkers).toBe(0);
  });

  it("drops [0] and a negative marker", () => {
    const body = parseNodeBody("A [0] B [-1] C.", refs);
    expect(body.lead[0]!.runs.some((r) => r.kind === "cite")).toBe(false);
    expect(body.lead[0]!.text).toBe("A [0] B [-1] C.");
    // [0] is a marker with no reference; [-1] is not marker-shaped at all.
    expect(body.unresolvedMarkers).toBe(1);
  });

  it("keeps a repeated marker on every occurrence", () => {
    const body = parseNodeBody("A [1]. B [1].", refs);
    const cites = body.lead.flatMap((p) => p.runs).filter((r) => r.kind === "cite");
    expect(cites.map((c) => (c.kind === "cite" ? c.index : 0))).toEqual([1, 1]);
  });

  it("handles several markers together, as a multi-source claim", () => {
    const body = parseNodeBody("A contested claim [1][2].", refs);
    const cites = body.lead[0]!.runs.filter((r) => r.kind === "cite");
    expect(cites).toHaveLength(2);
    expect(body.lead[0]!.text).toBe("A contested claim.");
  });

  it("does not treat a bracketed word as a citation", () => {
    const body = parseNodeBody("The mill [sic] burned.", refs);
    expect(body.lead[0]!.runs.some((r) => r.kind === "cite")).toBe(false);
    expect(body.lead[0]!.text).toBe("The mill [sic] burned.");
  });

  it("numbers citations in a heading's own text too", () => {
    const body = parseNodeBody("## History [2]\n\nA.", refs);
    expect(body.sections[0]!.heading).toBe("History");
    expect(body.sections[0]!.headingCites).toEqual([2]);
  });

  it("gives each citation a per-page occurrence id so a reference can link back", () => {
    const body = parseNodeBody("A [1]. B [2]. C [1].", refs);
    const cites = body.lead.flatMap((p) => p.runs).filter((r) => r.kind === "cite");
    const anchors = cites.map((c) => (c.kind === "cite" ? c.anchorId : ""));
    expect(new Set(anchors).size).toBe(3);
    expect(anchors.every((a) => a.startsWith("cite-"))).toBe(true);
  });
});

describe("citationStats", () => {
  const refs = [ref({ title: "One" }), ref({ title: "Two" }), ref({ title: "Three" })];

  it("counts how many references are actually cited, and which", () => {
    const body = parseNodeBody("A [1]. B [3].", refs);
    const stats = citationStats(body, refs);
    expect(stats.total).toBe(3);
    expect(stats.cited).toBe(2);
    expect(stats.uncited).toEqual([2]);
  });

  it("reports every reference uncited when the body has no markers", () => {
    const body = parseNodeBody("Plain prose with no citations.", refs);
    const stats = citationStats(body, refs);
    expect(stats.cited).toBe(0);
    expect(stats.uncited).toEqual([1, 2, 3]);
  });

  it("lists the first anchor for each cited reference, for the back-link", () => {
    const body = parseNodeBody("A [2]. B [2].", refs);
    const stats = citationStats(body, refs);
    expect(stats.firstAnchor.get(2)).toMatch(/^cite-/);
  });
});

describe("parseNodeBody - hostile input", () => {
  it("does not interpret raw HTML in the body", () => {
    const body = parseNodeBody('<script>alert(1)</script> and <b>bold</b>.', []);
    expect(body.lead[0]!.text).toBe('<script>alert(1)</script> and <b>bold</b>.');
    expect(body.lead[0]!.runs.every((r) => r.kind === "text")).toBe(true);
  });

  it("ignores a markdown link, because links belong in references", () => {
    const body = parseNodeBody("See [the report](https://evil.example/x).", []);
    expect(body.lead[0]!.text).toBe("See [the report](https://evil.example/x).");
  });

  it("treats #### and deeper as body text, not a section", () => {
    const body = parseNodeBody("## History\n\n#### Deep\n\nA.", []);
    expect(body.sections).toHaveLength(1);
    expect(body.sections[0]!.paragraphs.map((p) => p.text)).toEqual(["#### Deep", "A."]);
  });

  it("is not fooled by a heading marker mid-paragraph", () => {
    const body = parseNodeBody("A sentence ## not a heading.", []);
    expect(body.sections).toEqual([]);
    expect(body.lead[0]!.text).toBe("A sentence ## not a heading.");
  });

  it("caps pathological heading counts so one row cannot stall a render", () => {
    const many = Array.from({ length: 500 }, (_, i) => `## H${i}\n\nBody ${i}.`).join("\n\n");
    const body = parseNodeBody(many, []);
    expect(body.sections.length).toBeLessThanOrEqual(120);
    expect(body.truncated).toBe(true);
  });
});

describe("CONTROL ROWS - these must fail if the parser stops working", () => {
  it("CONTROL a flat unsectioned body yields no table of contents", () => {
    const body = parseNodeBody("One paragraph only.", []);
    expect(body.sections).toHaveLength(0);
  });

  it("CONTROL a body whose every marker is dangling counts zero cited", () => {
    const body = parseNodeBody("A [4]. B [5].", [ref()]);
    expect(citationStats(body, [ref()]).cited).toBe(0);
  });

  it("CONTROL a section id is stable across two parses of the same body", () => {
    const src = "## Industrial Revolution\n\nA.";
    const a = parseNodeBody(src, []).sections[0] as BodySection;
    const b = parseNodeBody(src, []).sections[0] as BodySection;
    expect(a.id).toBe(b.id);
  });
});

describe("MUTATION GAPS - rules a mutation run found unguarded", () => {
  it("does not record a dangling marker on a heading as a citation", () => {
    const body = parseNodeBody("## History [9]\n\nA.", [ref()]);
    expect(body.sections[0]!.heading).toBe("History [9]");
    expect(body.sections[0]!.headingCites).toEqual([]);
    expect(body.unresolvedMarkers).toBe(1);
  });

  it("links a reference back to its FIRST occurrence, not its last", () => {
    const refs = [ref({ title: "One" }), ref({ title: "Two" })];
    const body = parseNodeBody("A [2]. B [1]. C [2].", refs);
    const stats = citationStats(body, refs);
    expect(stats.firstAnchor.get(2)).toBe("cite-1");
    expect(stats.firstAnchor.get(1)).toBe("cite-2");
  });

  // Spec change, 13 Dec 2026: this used to assert the opposite. A heading with its
  // body one newline away was swallowed into a paragraph and "## " reached the page
  // as literal text. The first line of a block is now the heading and the rest of
  // the block is its first paragraph.
  it("recognises a heading whose body follows after a single newline", () => {
    const refs = [ref({ title: "One" })];
    const body = parseNodeBody("Lead.\n\n## History\nIt began [1].\nIt grew.\n\n## Economy\n\nIt traded.", refs);
    expect(body.lead.map((p) => p.text)).toEqual(["Lead."]);
    expect(body.sections.map((s) => s.heading)).toEqual(["History", "Economy"]);
    expect(body.sections[0]!.paragraphs.map((p) => p.text)).toEqual(["It began.\nIt grew."]);
    expect(body.sections[0]!.paragraphs[0]!.runs.some((r) => r.kind === "cite")).toBe(true);
    const everyText = [...body.lead, ...body.sections.flatMap((s) => s.paragraphs)].map((p) => p.text).join(" ");
    expect(everyText).not.toContain("##");
  });

  it("CONTROL a heading marker on a later line of a block is still body text", () => {
    const body = parseNodeBody("Text runs first.\n## not a heading", []);
    expect(body.sections).toEqual([]);
    expect(body.lead.map((p) => p.text)).toEqual(["Text runs first.\n## not a heading"]);
  });

  it("keeps a parent heading whose only content is its subsections", () => {
    const body = parseNodeBody("## History\n\n### Early years\n\nA.\n\n## Empty\n\n## Legacy\n\nB.", []);
    expect(body.sections.map((s) => s.heading)).toEqual(["History", "Early years", "Legacy"]);
  });
});
