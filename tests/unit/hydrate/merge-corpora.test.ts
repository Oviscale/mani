// Nineteen community entities hold 9-11 readable Wikipedia sources and need 12.
// Gatherers found 1-8 non-Wikipedia pages for each - council, charity, archive,
// academic and news - which is not enough on its own either. Together they clear
// the floor for some of them, so the two corpora have to become one without
// either losing its own material.
import { describe, expect, it } from "vitest";
import { mergeCorpora } from "../../../scripts/hydrate/merge-corpora.mjs";

const page = (text: string) => ({ extract: text.padEnd(450, " wordy") });
const base = () => ({
  sources: [{ slug: "kath-locke", resolvedTitle: "Kath Locke", extract: "A".repeat(600) }],
  expanded: {
    nodes: { "kath-locke": { title: "Kath Locke", linked: ["Moss Side", "Manchester"], files: ["File:A.jpg"], wikidata: "Q1" } },
    pages: { "Moss Side": page("moss"), Manchester: page("mcr") },
    files: { "File:A.jpg": { url: "https://x/A.jpg" } },
    properties: { "claims:Q1": { label: "Kath Locke", claims: {} } },
  },
});
const extra = () => ({
  sources: [
    { slug: "kath-locke", resolvedTitle: "Kath Locke (archive)", extract: "B".repeat(600) },
    { slug: "sylvia-tella", resolvedTitle: "Sylvia Tella", extract: "C".repeat(600) },
  ],
  expanded: {
    nodes: {
      "kath-locke": { title: "Kath Locke (archive)", linked: ["Manchester", "Archives Plus"], files: [], wikidata: null },
      "sylvia-tella": { title: "Sylvia Tella", linked: ["An event listing"], files: [], wikidata: null },
    },
    pages: { Manchester: page("a DIFFERENT manchester page"), "Archives Plus": page("archives"), "An event listing": page("listing") },
    files: {},
    properties: {},
  },
});

describe("mergeCorpora", () => {
  it("unions a node's linked sources, base order first, without duplicates", () => {
    const out = mergeCorpora(base(), extra());
    expect(out.expanded.nodes["kath-locke"]?.linked).toEqual(["Moss Side", "Manchester", "Archives Plus"]);
  });

  it("adds a node the base corpus does not have at all", () => {
    const out = mergeCorpora(base(), extra());
    expect(out.expanded.nodes["sylvia-tella"]?.linked).toEqual(["An event listing"]);
    expect(out.sources.find((s) => s.slug === "sylvia-tella")?.resolvedTitle).toBe("Sylvia Tella");
  });

  // The subject's own Wikipedia article is its primary source and the subject
  // gate was run against that title. An archive page must not displace it.
  it("keeps the base source row for a slug both corpora carry", () => {
    const out = mergeCorpora(base(), extra());
    const row = out.sources.filter((s) => s.slug === "kath-locke");
    expect(row).toHaveLength(1);
    expect(row[0]?.resolvedTitle).toBe("Kath Locke");
  });

  it("keeps the base node's title, files and wikidata id", () => {
    const node = mergeCorpora(base(), extra()).expanded.nodes["kath-locke"];
    expect(node?.title).toBe("Kath Locke");
    expect(node?.files).toEqual(["File:A.jpg"]);
    expect(node?.wikidata).toBe("Q1");
  });

  // Two corpora can hold a page under the same key. The base page is a fetched
  // Wikipedia extract the writer has already been cited against, so it wins.
  it("keeps the base page when both corpora hold the same key", () => {
    const out = mergeCorpora(base(), extra());
    expect(out.expanded.pages.Manchester?.extract).toContain("mcr");
    expect(out.expanded.pages["Archives Plus"]?.extract).toContain("archives");
  });

  it("carries both corpora's files and wikidata properties", () => {
    const out = mergeCorpora(base(), extra());
    expect(Object.keys(out.expanded.files)).toEqual(["File:A.jpg"]);
    expect(out.expanded.properties["claims:Q1"]).toBeDefined();
  });

  it("does not mutate either corpus it was given", () => {
    const b = base(); const e = extra();
    mergeCorpora(b, e);
    expect(b.expanded.nodes["kath-locke"]?.linked).toEqual(["Moss Side", "Manchester"]);
    expect(Object.keys(b.expanded.pages)).toEqual(["Moss Side", "Manchester"]);
    expect(e.sources).toHaveLength(2);
  });

  it("reports what it merged, so a silent no-op is visible", () => {
    const out = mergeCorpora(base(), extra());
    expect(out.report).toMatchObject({ nodesAdded: 1, nodesExtended: 1, pagesAdded: 2, sourcesAdded: 1 });
  });

  it("survives a corpus with no nodes, pages or sources", () => {
    const out = mergeCorpora(base(), { sources: [], expanded: {} });
    expect(out.expanded.nodes["kath-locke"]?.linked).toEqual(["Moss Side", "Manchester"]);
    expect(out.report.nodesAdded).toBe(0);
  });
});
