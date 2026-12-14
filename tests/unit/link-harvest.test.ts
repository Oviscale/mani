import { describe, expect, it } from "vitest";
import { normaliseWikiTitle, matchWikiLinks, proposeEdges, type HarvestEntity } from "@/lib/content/link-harvest";

const entities: HarvestEntity[] = [
  { id: 1, slug: "manchester", label: "Manchester" },
  { id: 2, slug: "salford", label: "Salford" },
  { id: 3, slug: "the-hacienda", label: "The Haçienda" },
  { id: 4, slug: "manchester-ship-canal", label: "Manchester Ship Canal" },
  { id: 5, slug: "peterloo-massacre", label: "Peterloo Massacre" },
];

describe("normaliseWikiTitle", () => {
  it("lowercases, strips accents and collapses punctuation", () => {
    expect(normaliseWikiTitle("The Haçienda")).toBe("the hacienda");
    expect(normaliseWikiTitle("Manchester_Ship_Canal")).toBe("manchester ship canal");
    expect(normaliseWikiTitle("  Peterloo   Massacre  ")).toBe("peterloo massacre");
  });

  it("drops a parenthetical disambiguator, which Wikipedia adds and Mani does not use", () => {
    expect(normaliseWikiTitle("Manchester (disambiguation)")).toBe("manchester");
    expect(normaliseWikiTitle("Mercury (planet)")).toBe("mercury");
  });

  it("CONTROL does not merge two genuinely different titles", () => {
    expect(normaliseWikiTitle("Salford")).not.toBe(normaliseWikiTitle("Salford Quays"));
  });
});

describe("matchWikiLinks", () => {
  it("matches a link to an existing entity by normalised title", () => {
    const matches = matchWikiLinks(["Salford", "Manchester_Ship_Canal"], entities);
    expect(matches.map((m) => m.slug)).toEqual(["salford", "manchester-ship-canal"]);
  });

  it("matches across accents and underscores", () => {
    expect(matchWikiLinks(["The_Haçienda"], entities).map((m) => m.slug)).toEqual(["the-hacienda"]);
  });

  it("drops a link that matches nothing in Mani, rather than inventing an entity", () => {
    expect(matchWikiLinks(["Liverpool", "Category:Cities", "File:Map.png"], entities)).toEqual([]);
  });

  // Each link here normalises to the label of an entity in the fixture ("Talk:Talk"
  // to "talk talk", "Help:Me" to "help me", "Portal:England" to "portal england"),
  // so with the namespace rule removed every one of them matches. The old fixture
  // used links that matched nothing either way, so it passed with the rule deleted.
  it("CONTROL ignores Wikipedia namespaces, which are not subjects", () => {
    const withNamesakes: HarvestEntity[] = [
      ...entities,
      { id: 6, slug: "talk-talk", label: "Talk Talk" },
      { id: 7, slug: "help-me", label: "Help Me" },
      { id: 8, slug: "portal-england", label: "Portal England" },
    ];
    const noise = ["Talk:Talk", "Help:Me", "Portal:England", " Talk:Talk", "talk:talk"];
    expect(matchWikiLinks(noise, withNamesakes)).toEqual([]);
    // The same subjects linked as articles do match, so the fixture can match.
    expect(matchWikiLinks(["Talk Talk", "Help Me", "Portal England"], withNamesakes).map((e) => e.slug)).toEqual([
      "talk-talk",
      "help-me",
      "portal-england",
    ]);
  });

  it("de-duplicates a target linked several times", () => {
    expect(matchWikiLinks(["Salford", "Salford", "salford"], entities)).toHaveLength(1);
  });
});

describe("proposeEdges", () => {
  it("proposes an edge per matched link, carrying the page it was read from", () => {
    const edges = proposeEdges("manchester", ["Salford"], entities, "https://en.wikipedia.org/wiki/Manchester");
    expect(edges).toEqual([
      {
        src_slug: "manchester",
        dst_slug: "salford",
        rel: "linked from source",
        confidence: 0.5,
        source: "https://en.wikipedia.org/wiki/Manchester",
      },
    ]);
  });

  it("never proposes a self-edge, which the schema forbids", () => {
    expect(proposeEdges("manchester", ["Manchester"], entities, "https://en.wikipedia.org/wiki/Manchester")).toEqual([]);
  });

  it("CONTROL proposes below full confidence, so nothing reads as reviewed", () => {
    const edges = proposeEdges("manchester", ["Salford", "Peterloo Massacre"], entities, "https://en.wikipedia.org/wiki/Manchester");
    expect(edges.every((e) => e.confidence < 1)).toBe(true);
    expect(edges).toHaveLength(2);
  });

  it("CONTROL refuses a source that is not an http(s) URL, so provenance cannot be faked", () => {
    expect(proposeEdges("manchester", ["Salford"], entities, "javascript:alert(1)")).toEqual([]);
    expect(proposeEdges("manchester", ["Salford"], entities, "")).toEqual([]);
  });

  it("skips a source entity that is not itself in the graph", () => {
    expect(proposeEdges("nowhere", ["Salford"], entities, "https://en.wikipedia.org/wiki/Nowhere")).toEqual([]);
  });
});

describe("MUTATION GAPS - rules a mutation run found unguarded", () => {
  const withTalk: HarvestEntity[] = [...entities, { id: 6, slug: "talk-talk", label: "Talk Talk" }];

  it("does not match a namespace link to an entity whose label it would otherwise normalise to", () => {
    // Without the namespace rule "Talk:Talk" normalises to "talk talk" and matches the band.
    expect(matchWikiLinks(["Talk:Talk"], withTalk)).toEqual([]);
    expect(matchWikiLinks(["Talk Talk"], withTalk).map((e) => e.slug)).toEqual(["talk-talk"]);
  });

  it("refuses a source page URL that carries credentials", () => {
    expect(proposeEdges("manchester", ["Salford"], entities, "https://user:secret@en.wikipedia.org/wiki/Manchester")).toEqual([]);
  });
});
