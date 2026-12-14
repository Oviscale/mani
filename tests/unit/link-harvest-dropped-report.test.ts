// A dropped disambiguation must be visible, not silent.
//
// The disambiguator vocabulary in link-harvest.ts is hand written, and it is
// deliberately fail-closed: wording it does not know is compatible with nothing
// and the link is dropped rather than guessed at. That is the right default, but
// until 14 December 2026 a drop left no trace, so a legitimate link lost to a
// missing word looked identical to a correctly rejected one and the vocabulary
// could only be grown by guesswork.
//
// This does NOT change what is proposed. It records WHY each candidate was
// dropped, so the next word added to the vocabulary is added on evidence.

import { describe, expect, it } from "vitest";
import { harvestLinks, proposeEdgeReport, proposeEdges, type HarvestEntity } from "@/lib/content/link-harvest";

const entities: HarvestEntity[] = [
  { id: 1, slug: "manchester", label: "Manchester", type: "place" },
  { id: 2, slug: "salford", label: "Salford", type: "place" },
  { id: 3, slug: "victoria-station", label: "Victoria", type: "place" },
  { id: 4, slug: "james", label: "James", type: "music" },
];
const page = "https://en.wikipedia.org/wiki/Manchester";

describe("harvestLinks reports what it dropped", () => {
  it("records the link, its disambiguator and the target type it was tested against", () => {
    const { matched, dropped } = harvestLinks(["Salford (UK Parliament constituency)"], entities);
    expect(matched).toEqual([]);
    expect(dropped).toEqual([
      { link: "Salford (UK Parliament constituency)", disambiguator: "uk parliament constituency", slug: "salford", type: "place" },
    ]);
  });

  it("CONTROL a plain link is matched and reported as dropped by nothing", () => {
    const { matched, dropped } = harvestLinks(["Salford"], entities);
    expect(matched.map((m) => m.slug)).toEqual(["salford"]);
    expect(dropped).toEqual([]);
  });

  it("CONTROL a disambiguator that FITS the type is matched, not dropped", () => {
    const { matched, dropped } = harvestLinks(["Victoria (railway station)"], entities);
    expect(matched.map((m) => m.slug)).toEqual(["victoria-station"]);
    expect(dropped).toEqual([]);
  });

  it("CONTROL a link with no matching entity is not reported as a dropped disambiguation", () => {
    // Nothing was dropped on type grounds: there was no target to test against.
    expect(harvestLinks(["Leeds (city)"], entities).dropped).toEqual([]);
  });

  // "James (band)" FITS: the james entity is type music and "band" is in the
  // music vocabulary, so a novel is used here instead. Getting this wrong once
  // is why the fixture names the type it is testing against.
  it("still lets a later plain link match after a disambiguated one was dropped", () => {
    const { matched, dropped } = harvestLinks(["James (novel)", "James"], entities);
    expect(matched.map((m) => m.slug)).toEqual(["james"]);
    expect(dropped.map((d) => d.disambiguator)).toEqual(["novel"]);
  });

  it("CONTROL a disambiguator in the target's OWN vocabulary is matched", () => {
    const { matched, dropped } = harvestLinks(["James (band)"], entities);
    expect(matched.map((m) => m.slug)).toEqual(["james"]);
    expect(dropped).toEqual([]);
  });
});

describe("proposeEdgeReport", () => {
  it("returns the edges and the drops together", () => {
    const report = proposeEdgeReport("manchester", ["Salford (UK Parliament constituency)", "James"], entities, page);
    expect(report.edges.map((e) => e.dst_slug)).toEqual(["james"]);
    expect(report.dropped.map((d) => d.slug)).toEqual(["salford"]);
  });

  it("CONTROL reports no drops when the source page is untrustworthy, and no edges either", () => {
    const report = proposeEdgeReport("manchester", ["Salford (UK Parliament constituency)"], entities, "javascript:alert(1)");
    expect(report).toEqual({ edges: [], dropped: [] });
  });

  it("CONTROL proposeEdges is unchanged and still returns the edges alone", () => {
    const edges = proposeEdges("manchester", ["Salford (UK Parliament constituency)", "James"], entities, page);
    expect(edges.map((e) => e.dst_slug)).toEqual(["james"]);
    expect(proposeEdgeReport("manchester", ["Salford (UK Parliament constituency)", "James"], entities, page).edges).toEqual(edges);
  });
});
