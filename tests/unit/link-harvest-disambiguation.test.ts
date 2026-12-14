import { describe, expect, it } from "vitest";
import * as harvest from "@/lib/content/link-harvest";
import { matchWikiLinks, proposeEdges, type HarvestEntity } from "@/lib/content/link-harvest";

// A Wikipedia title's trailing parenthetical says WHICH subject of that name the
// link means. Dropping it and matching on the bare name proposes an edge to a
// different subject that happens to share the name.
const entities = [
  { id: 1, slug: "manchester", label: "Manchester", type: "place" },
  { id: 2, slug: "salford", label: "Salford", type: "place" },
  { id: 3, slug: "victoria", label: "Victoria", type: "place" },
  { id: 4, slug: "james", label: "James", type: "person" },
  { id: 5, slug: "oasis", label: "Oasis", type: "music" },
  { id: 6, slug: "factory-records", label: "Factory Records", type: "org" },
  { id: 7, slug: "untyped", label: "Mercury" },
] as HarvestEntity[];

const slugs = (links: string[]) => matchWikiLinks(links, entities).map((e) => e.slug);

describe("matchWikiLinks - disambiguated links", () => {
  it("does not match a constituency to the city of the same name", () => {
    expect(slugs(["Salford (UK Parliament constituency)"])).toEqual([]);
  });

  it("does not match a queen to the railway station of the same name", () => {
    expect(slugs(["Victoria (queen)"])).toEqual([]);
  });

  it("does not match a band to the person of the same name", () => {
    expect(slugs(["James (band)"])).toEqual([]);
  });

  it("CONTROL the same names with no disambiguator still match", () => {
    expect(slugs(["Salford", "Victoria", "James"])).toEqual(["salford", "victoria", "james"]);
  });

  it("CONTROL a disambiguator that agrees with the entity's type still matches", () => {
    expect(slugs(["Oasis (band)", "Victoria (railway station)", "James (footballer)", "Factory Records (record label)"])).toEqual([
      "oasis",
      "victoria",
      "james",
      "factory-records",
    ]);
  });

  it("drops a disambiguator it cannot place, rather than guessing", () => {
    expect(slugs(["Salford (disambiguation)", "Victoria (1837)", "Oasis (Manchester)", "James (xyzzy)"])).toEqual([]);
  });

  it("drops any disambiguated link to an entity whose type is not known", () => {
    expect(slugs(["Mercury (planet)", "Mercury (band)"])).toEqual([]);
    expect(slugs(["Mercury"])).toEqual(["untyped"]);
  });

  it("still matches the plain link after a disambiguated one for the same name was dropped", () => {
    expect(slugs(["Victoria (queen)", "Victoria"])).toEqual(["victoria"]);
    expect(slugs(["James (band)", "James_(footballer)"])).toEqual(["james"]);
  });

  it("proposes no edge from a dropped disambiguated link", () => {
    const edges = proposeEdges(
      "manchester",
      ["Salford (UK Parliament constituency)", "Victoria (queen)", "James (band)", "Oasis (band)"],
      entities,
      "https://en.wikipedia.org/wiki/Manchester",
    );
    expect(edges.map((e) => e.dst_slug)).toEqual(["oasis"]);
  });
});

describe("wikiDisambiguator", () => {
  const wikiDisambiguator = (title: string): string | null => {
    const fn = (harvest as unknown as { wikiDisambiguator?: (t: string) => string | null }).wikiDisambiguator;
    expect(fn, "link-harvest must export wikiDisambiguator").toBeTypeOf("function");
    return fn!(title);
  };

  it("returns the trailing parenthetical, lower-cased, and null when there is none", () => {
    expect(wikiDisambiguator("James (band)")).toBe("band");
    expect(wikiDisambiguator("Salford_(UK_Parliament_constituency)")).toBe("uk parliament constituency");
    expect(wikiDisambiguator("Salford")).toBeNull();
    expect(wikiDisambiguator("(What's the Story) Morning Glory?")).toBeNull();
  });
});
