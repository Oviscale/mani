import { describe, expect, it } from "vitest";
import { resolveSharedSources, seedProblem, validateSeed, type SeedEntity } from "@/lib/content/seed-record";

const row = (over: Partial<SeedEntity> = {}): SeedEntity => ({
  label: "Hulme",
  type: "place",
  category: "Why You Love Manchester",
  ...over,
});

describe("seedProblem", () => {
  it("accepts a row with no source at all", () => {
    // The whole point: absence must be representable. The four-tuple this
    // replaces had no way to say "no source found".
    expect(seedProblem(row({ source: undefined }))).toBeNull();
  });

  it("accepts a source that states its relation", () => {
    expect(seedProblem(row({ source: { url: "https://example.org/a", relation: "about" } }))).toBeNull();
    expect(seedProblem(row({ source: { url: "https://example.org/a", relation: "mentions" } }))).toBeNull();
  });

  it("rejects a source with an unrecognised relation", () => {
    const bad = row({ source: { url: "https://example.org/a", relation: "relevant" as never } });
    expect(seedProblem(bad)).toContain("relation must be one of");
  });

  it("rejects a source that is not an http url", () => {
    expect(seedProblem(row({ source: { url: "see the handbook", relation: "about" } }))).toBe("source url is not a url");
    expect(seedProblem(row({ source: { url: "ftp://x/y", relation: "about" } }))).toBe("source url is not http(s)");
  });

  it("rejects an empty label", () => {
    expect(seedProblem(row({ label: "   " }))).toBe("label is empty");
  });
});

describe("resolveSharedSources", () => {
  const kathLocke = "https://en.wikipedia.org/wiki/Kath_Locke";

  it("downgrades a second claim on the same about-source instead of accepting it", () => {
    // The live defect, reproduced: five entities carry Kath Locke's article as
    // their source. One of them is Kath Locke.
    const { resolved, downgraded } = resolveSharedSources([
      row({ label: "Kath Locke", source: { url: kathLocke, relation: "about" } }),
      row({ label: "Ada Phillips", source: { url: kathLocke, relation: "about" } }),
      row({ label: "Abasindi Co-operative", source: { url: kathLocke, relation: "about" } }),
    ]);
    expect(resolved[0]?.source?.relation).toBe("about");
    expect(resolved[1]?.source?.relation).toBe("mentions");
    expect(resolved[2]?.source?.relation).toBe("mentions");
    expect(downgraded.map((d) => d.label)).toEqual(["Ada Phillips", "Abasindi Co-operative"]);
  });

  it("keeps the evidence rather than discarding it", () => {
    // Refusing the page was the other error. A page naming Ada Phillips is
    // still evidence about Ada Phillips; it is just not a page about her.
    const { resolved } = resolveSharedSources([
      row({ label: "Kath Locke", source: { url: kathLocke, relation: "about" } }),
      row({ label: "Ada Phillips", source: { url: kathLocke, relation: "about" } }),
    ]);
    expect(resolved[1]?.source?.url).toBe(kathLocke);
  });

  it("leaves two rows sharing a page as mentions alone", () => {
    const { downgraded } = resolveSharedSources([
      row({ label: "A", source: { url: kathLocke, relation: "mentions" } }),
      row({ label: "B", source: { url: kathLocke, relation: "mentions" } }),
    ]);
    expect(downgraded).toEqual([]);
  });

  it("CONTROL two different pages are not treated as a clash", () => {
    const { downgraded } = resolveSharedSources([
      row({ label: "A", source: { url: "https://example.org/a", relation: "about" } }),
      row({ label: "B", source: { url: "https://example.org/b", relation: "about" } }),
    ]);
    expect(downgraded).toEqual([]);
  });
});

describe("validateSeed", () => {
  it("reports every bad row, not just the first", () => {
    const problems = validateSeed([
      row({ label: "", source: undefined }),
      row({ label: "B", source: { url: "nope", relation: "about" } }),
      row({ label: "C", source: undefined }),
    ]);
    expect(problems.map((p) => p.label)).toEqual(["", "B"]);
  });

  it("CONTROL a clean seed reports nothing", () => {
    expect(validateSeed([row({ source: { url: "https://example.org/a", relation: "about" } })])).toEqual([]);
  });
});
