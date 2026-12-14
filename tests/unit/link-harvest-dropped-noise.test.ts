// The dropped-link report must be worth reading.
//
// 14 December 2026, found by adversarial review over 20,000 seeded runs of the
// previous version: 1,537 runs produced duplicate rows for a repeated link,
// 6,396 recorded the source entry's own self-link, and 2,101 recorded a drop
// for a target that was then proposed anyway through a plain link. A report
// that noisy is not evidence for growing the vocabulary, which is the only
// reason it exists.
//
// What is PROPOSED is still unchanged by any of this.

import { describe, expect, it } from "vitest";
import { proposeEdgeReport, type HarvestEntity } from "@/lib/content/link-harvest";

const entities: HarvestEntity[] = [
  { id: 1, slug: "manchester", label: "Manchester", type: "place" },
  { id: 2, slug: "salford", label: "Salford", type: "place" },
  { id: 3, slug: "james", label: "James", type: "music" },
];
const page = "https://en.wikipedia.org/wiki/Manchester";
const report = (links: string[]) => proposeEdgeReport("manchester", links, entities, page);

describe("the dropped report is de-noised", () => {
  it("records a repeated refusal once", () => {
    const { dropped } = report([
      "Salford (UK Parliament constituency)",
      "Salford (UK Parliament constituency)",
      "Salford_(UK_Parliament_constituency)",
    ]);
    expect(dropped).toHaveLength(1);
    expect(dropped[0]?.slug).toBe("salford");
  });

  it("does not record the source entry refusing a link to ITSELF", () => {
    expect(report(["Manchester (disambiguation)"]).dropped).toEqual([]);
  });

  it("does not record a target that was proposed anyway through a plain link", () => {
    const { edges, dropped } = report(["Salford (UK Parliament constituency)", "Salford"]);
    expect(edges.map((e) => e.dst_slug)).toEqual(["salford"]);
    expect(dropped).toEqual([]);
  });

  it("CONTROL still records a genuine refusal with no plain link behind it", () => {
    const { edges, dropped } = report(["Salford (UK Parliament constituency)", "James"]);
    expect(edges.map((e) => e.dst_slug)).toEqual(["james"]);
    expect(dropped).toHaveLength(1);
    expect(dropped[0]).toMatchObject({ slug: "salford", disambiguator: "uk parliament constituency", type: "place" });
  });

  it("CONTROL two different targets refused are two rows", () => {
    const { dropped } = report(["Salford (UK Parliament constituency)", "James (novel)"]);
    expect(dropped.map((d) => d.slug).sort()).toEqual(["james", "salford"]);
  });

  it("CONTROL the same target refused under two DIFFERENT disambiguators is two rows", () => {
    const { dropped } = report(["Salford (UK Parliament constituency)", "Salford (novel)"]);
    expect(dropped).toHaveLength(2);
    expect(dropped.map((d) => d.disambiguator).sort()).toEqual(["novel", "uk parliament constituency"]);
  });
});
