// A source is published under the name of whoever published it.
//
// build-prose.mjs built every reference with `publisher: "Wikipedia"` and a title
// of `${page.title} - Wikipedia`, because until 1 January 2027 every source in
// this pipeline was a Wikipedia page. Edwin widened the sourcing that day to
// government, charity, news, academic and .org pages. Left as it was, a
// Manchester City Council page or a BBC article would be cited to Wikipedia -
// which is a false attribution published on a public page, and the reference
// block is exactly where a reader checks the claim.
//
// The default stays "Wikipedia" so the 227 already-fetched Wikipedia sources,
// which carry no publisher field, keep citing correctly.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { buildSources } from "../../../scripts/hydrate/prose-sources.mjs";

const TODAY = "2027-01-01";

const wikiNode = {
  slug: "castlefield",
  resolvedTitle: "Castlefield",
  articleUrl: "https://en.wikipedia.org/wiki/Castlefield",
  extract: "x".repeat(900),
};

describe("buildSources attribution", () => {
  it("keeps Wikipedia attribution when a page names no publisher", () => {
    const state = { nodes: { castlefield: { linked: ["Bridgewater Canal"] } },
      pages: { "Bridgewater Canal": { title: "Bridgewater Canal", url: "https://en.wikipedia.org/wiki/Bridgewater_Canal", extract: "y".repeat(400) } } };
    const refs = buildSources(wikiNode, state, TODAY);
    expect(refs[0]?.publisher).toBe("Wikipedia");
    expect(refs[0]?.title).toBe("Castlefield - Wikipedia");
    expect(refs[1]?.publisher).toBe("Wikipedia");
    expect(refs[1]?.title).toBe("Bridgewater Canal - Wikipedia");
  });

  // The defect. Before the fix both of these came back as Wikipedia.
  it("uses the node's own publisher for a non-Wikipedia primary source", () => {
    const node = {
      slug: "moss-side-baptist-church",
      resolvedTitle: "Moss Side Baptist Church",
      articleUrl: "https://www.manchester.gov.uk/example",
      extract: "z".repeat(1300),
      publisher: "Manchester City Council",
    };
    const refs = buildSources(node, { nodes: {}, pages: {} }, TODAY);
    expect(refs[0]?.publisher).toBe("Manchester City Council");
    expect(refs[0]?.title).toBe("Moss Side Baptist Church");
    expect(refs[0]?.title).not.toContain("Wikipedia");
  });

  it("uses each related page's own publisher", () => {
    const state = {
      nodes: { castlefield: { linked: ["Council page", "BBC report"] } },
      pages: {
        "Council page": { title: "Council page", url: "https://www.manchester.gov.uk/a", extract: "a".repeat(400), publisher: "Manchester City Council" },
        "BBC report": { title: "BBC report", url: "https://www.bbc.co.uk/news/b", extract: "b".repeat(400), publisher: "BBC News" },
      },
    };
    const refs = buildSources(wikiNode, state, TODAY);
    expect(refs.map((r) => r.publisher)).toEqual(["Wikipedia", "Manchester City Council", "BBC News"]);
    expect(refs[1]?.title).toBe("Council page");
    expect(refs[2]?.title).toBe("BBC report");
  });

  // Control: a mixed set must not have one publisher leak across the others. If
  // this ever returns three identical publishers the fix has collapsed back into
  // a constant and every test above passes for the wrong reason.
  it("does not let one publisher leak across a mixed set", () => {
    const state = {
      nodes: { castlefield: { linked: ["Council page", "Wiki page"] } },
      pages: {
        "Council page": { title: "Council page", url: "https://www.manchester.gov.uk/a", extract: "a".repeat(400), publisher: "Manchester City Council" },
        "Wiki page": { title: "Wiki page", url: "https://en.wikipedia.org/wiki/Wiki_page", extract: "b".repeat(400) },
      },
    };
    const refs = buildSources(wikiNode, state, TODAY);
    expect(new Set(refs.map((r) => r.publisher)).size).toBe(2);
    expect(refs[2]?.title).toBe("Wiki page - Wikipedia");
  });
});

describe("buildSources shape is unchanged", () => {
  it("still puts the subject's own source first and caps the list at 22", () => {
    const linked = Array.from({ length: 40 }, (_, i) => `p${i}`);
    const pages = Object.fromEntries(linked.map((t) => [t, { title: t, url: `https://example.org/${t}`, extract: "c".repeat(400) }]));
    const refs = buildSources(wikiNode, { nodes: { castlefield: { linked } }, pages }, TODAY);
    expect(refs[0]?.url).toBe(wikiNode.articleUrl);
    expect(refs).toHaveLength(22);
    for (const r of refs) expect(r.accessed).toBe(TODAY);
  });

  it("drops a page with no extract or an extract under 200 characters", () => {
    const state = {
      nodes: { castlefield: { linked: ["thin", "empty", "fat"] } },
      pages: {
        thin: { title: "thin", url: "https://example.org/t", extract: "d".repeat(199) },
        empty: { title: "empty", url: "https://example.org/e" },
        fat: { title: "fat", url: "https://example.org/f", extract: "d".repeat(200) },
      },
    };
    expect(buildSources(wikiNode, state, TODAY).map((r) => r.title)).toEqual(["Castlefield - Wikipedia", "fat - Wikipedia"]);
  });
});

// A comment is not a control: assert against the live source of build-prose.mjs,
// comments stripped, so reverting the wiring fails here.
describe("build-prose.mjs is wired to it", () => {
  const code = readFileSync(path.join(process.cwd(), "scripts", "hydrate", "build-prose.mjs"), "utf8")
    .replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

  it("imports buildSources from prose-sources.mjs", () => {
    expect(code).toMatch(/import\s*\{[^}]*buildSources[^}]*\}\s*from\s*["']\.\/prose-sources\.mjs["']/);
  });

  it("no longer declares its own buildSources", () => {
    expect(code).not.toMatch(/function\s+buildSources\s*\(/);
  });

  it("no longer hardcodes a Wikipedia publisher", () => {
    expect(code).not.toMatch(/publisher:\s*["']Wikipedia["']/);
  });
});
