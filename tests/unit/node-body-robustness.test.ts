import { describe, expect, it } from "vitest";
import { parseNodeBody } from "@/lib/content/node-body";

describe("DEFECT 4 - the section cap drops the overflow instead of misfiling it", () => {
  const many = Array.from({ length: 500 }, (_, i) => `## H${i}\n\nBody ${i}.`).join("\n\n");

  it("keeps 120 sections, each holding only its own paragraph", () => {
    const body = parseNodeBody(`Lead.\n\n${many}`, []);
    expect(body.sections).toHaveLength(120);
    expect(body.truncated).toBe(true);
    for (const [i, section] of body.sections.entries()) {
      expect(section.heading).toBe(`H${i}`);
      expect(section.paragraphs.map((p) => p.text)).toEqual([`Body ${i}.`]);
    }
  });

  it("CONTROL nothing written under a dropped heading appears anywhere in the body", () => {
    const body = parseNodeBody(many, []);
    const all = [...body.lead, ...body.sections.flatMap((s) => s.paragraphs)].map((p) => p.text);
    expect(all).toContain("Body 119.");
    expect(all).not.toContain("Body 120.");
    expect(all).not.toContain("Body 499.");
    expect(all).toHaveLength(120);
  });

  it("does not count citations or dangling markers from the dropped overflow", () => {
    const tail = "## Over\n\nDropped [1] and [9].";
    const body = parseNodeBody(`${many.split("\n\n").slice(0, 240).join("\n\n")}\n\n${tail}`, [
      { kind: "web", title: "A", url: "https://example.org/a" },
    ]);
    expect(body.truncated).toBe(true);
    expect(body.unresolvedMarkers).toBe(0);
    expect(body.sections.flatMap((s) => s.paragraphs).flatMap((p) => p.runs).some((r) => r.kind === "cite")).toBe(false);
  });

  it("CONTROL a body of exactly 120 sections is not reported as cut", () => {
    const exact = Array.from({ length: 120 }, (_, i) => `## H${i}\n\nBody ${i}.`).join("\n\n");
    const body = parseNodeBody(exact, []);
    expect(body.sections).toHaveLength(120);
    expect(body.truncated).toBe(false);
  });
});

describe("DEFECT 5 - line endings and whitespace-only blank lines", () => {
  const expected = {
    lead: ["Lead para."],
    sections: [
      ["History", ["It began.", "It went on."]],
      ["Economy", ["It traded."]],
    ],
  };
  const shape = (source: string) => {
    const body = parseNodeBody(source, []);
    return {
      lead: body.lead.map((p) => p.text),
      sections: body.sections.map((s) => [s.heading, s.paragraphs.map((p) => p.text)]),
    };
  };
  const lf = "Lead para.\n\n## History\n\nIt began.\n\nIt went on.\n\n## Economy\n\nIt traded.";

  it("CONTROL the LF body parses to a lead and two sections", () => {
    expect(shape(lf)).toEqual(expected);
  });

  it("parses a CRLF body exactly as the LF body", () => {
    expect(shape(lf.replaceAll("\n", "\r\n"))).toEqual(expected);
  });

  it("parses a bare-CR body exactly as the LF body", () => {
    expect(shape(lf.replaceAll("\n", "\r"))).toEqual(expected);
  });

  it("treats a line of spaces or tabs as a blank line", () => {
    expect(shape(lf.replaceAll("\n\n", "\n \t \n"))).toEqual(expected);
    expect(shape(lf.replaceAll("\n\n", "\n\u00a0\n"))).toEqual(expected);
  });

  it("leaves no carriage return in a heading or in paragraph text", () => {
    const body = parseNodeBody("Lead.\r\n\r\n## History\r\nFirst line\r\nsecond line.", []);
    expect(body.sections[0]!.heading).toBe("History");
    expect(body.sections[0]!.id).toBe("s-history");
    expect(JSON.stringify(body)).not.toContain("\\r");
  });
});

describe("DEFECT 6 - section ids are unique by construction", () => {
  const ids = (headings: string[]) =>
    parseNodeBody(headings.map((h) => `## ${h}\n\nText.`).join("\n\n"), []).sections.map((s) => s.id);

  it("gives Notes, Notes, Notes 2 three different ids", () => {
    const got = ids(["Notes", "Notes", "Notes 2"]);
    expect(got).toHaveLength(3);
    expect(new Set(got).size).toBe(3);
    expect(got[0]).toBe("s-notes");
    expect(got[1]).toBe("s-notes-2");
  });

  it("CONTROL no pile of colliding headings ever yields a repeated id", () => {
    const headings = [
      "Notes", "Notes 2", "Notes", "Notes", "Notes 2", "Notes 3", "Notes-2", "notes", "NOTES!", "Notes 2 2",
      "!!!", "???", "Section", "Section 2", "section", "文化", "文化", "История",
    ];
    const got = ids(headings);
    expect(got).toHaveLength(headings.length);
    expect(new Set(got).size).toBe(headings.length);
  });

  it("keeps non-Latin headings distinguishable instead of calling them all s-section", () => {
    const got = ids(["История", "Экономика", "文化", "التاريخ"]);
    expect(new Set(got).size).toBe(4);
    for (const id of got) expect(id.startsWith("s-section")).toBe(false);
    expect(got[0]).toBe("s-история");
    expect(got[2]).toBe("s-文化");
  });

  it("produces ids with no whitespace, so each is usable as a URL fragment", () => {
    for (const id of ids(["Café society", "文化 と 歴史", "A\tB", "Rock & Roll"])) {
      expect(id).toMatch(/^s-[^\s#"'<>]+$/u);
    }
  });

  it("CONTROL Latin headings keep the ids they had before", () => {
    expect(ids(["History", "Industrial Revolution", "Rock & Roll"])).toEqual([
      "s-history",
      "s-industrial-revolution",
      "s-rock-roll",
    ]);
  });
});
