// Fifteen entities were fetched against the wrong Wikipedia article, or never
// fetched at all because their row carried no article URL. Five different slugs
// had all been given "Kath Locke". These assert the override application and,
// separately, that the recorded overrides are honest: every one carries the
// first sentence of the article that was fetched to justify it.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyTitleOverrides } from "../../../scripts/hydrate/title-overrides.mjs";

type Row = { slug: string; title: string | null };

const rows = (): Row[] => [
  { slug: "alan-turing", title: null },
  { slug: "cheetham-hill", title: "Cheetham Hill" },
  { slug: "manchester", title: "Manchester" },
];

describe("applyTitleOverrides", () => {
  it("fills a title a row does not have", () => {
    const out = applyTitleOverrides(rows(), [{ slug: "alan-turing", title: "Alan Turing" }]);
    expect(out.worklist.find((r) => r.slug === "alan-turing")?.title).toBe("Alan Turing");
    expect(out.applied).toEqual([{ slug: "alan-turing", was: null, now: "Alan Turing" }]);
  });

  it("replaces a title the row already has, and records what it replaced", () => {
    const out = applyTitleOverrides(rows(), [{ slug: "cheetham-hill", title: "Cheetham, Manchester" }]);
    expect(out.worklist.find((r) => r.slug === "cheetham-hill")?.title).toBe("Cheetham, Manchester");
    expect(out.applied).toEqual([{ slug: "cheetham-hill", was: "Cheetham Hill", now: "Cheetham, Manchester" }]);
  });

  it("leaves every other row alone", () => {
    const out = applyTitleOverrides(rows(), [{ slug: "alan-turing", title: "Alan Turing" }]);
    expect(out.worklist.find((r) => r.slug === "manchester")?.title).toBe("Manchester");
    expect(out.worklist).toHaveLength(3);
  });

  // An override for a slug that is not in the graph is a typo, and a silent
  // no-op would hide it.
  it("reports an override whose slug is not in the worklist", () => {
    const out = applyTitleOverrides(rows(), [{ slug: "not-a-slug", title: "X" }]);
    expect(out.missing).toEqual(["not-a-slug"]);
    expect(out.applied).toEqual([]);
  });

  it("reports an override that changes nothing, rather than counting it as applied", () => {
    const out = applyTitleOverrides(rows(), [{ slug: "manchester", title: "Manchester" }]);
    expect(out.applied).toEqual([]);
    expect(out.unchanged).toEqual(["manchester"]);
  });

  it("refuses an override with no title, rather than blanking the row", () => {
    const out = applyTitleOverrides(rows(), [{ slug: "cheetham-hill", title: "" } as never]);
    expect(out.worklist.find((r) => r.slug === "cheetham-hill")?.title).toBe("Cheetham Hill");
    expect(out.refused).toEqual(["cheetham-hill"]);
  });

  it("does not mutate the worklist it was given", () => {
    const original = rows();
    applyTitleOverrides(original, [{ slug: "cheetham-hill", title: "Cheetham, Manchester" }]);
    expect(original.find((r) => r.slug === "cheetham-hill")?.title).toBe("Cheetham Hill");
  });
});

describe("the recorded overrides", () => {
  const file = JSON.parse(readFileSync(path.join("data", "hydrate", "title-overrides.json"), "utf8"));

  it("is not empty, so a passing sweep over it means something", () => {
    expect(file.overrides.length).toBeGreaterThan(0);
  });

  // Every override is a claim that an article is about a subject. The evidence
  // for that claim is the first sentence of the article, fetched and quoted.
  it("gives every override a title and a quoted justification", () => {
    for (const o of file.overrides) {
      expect(o.slug, JSON.stringify(o)).toMatch(/^[a-z0-9-]+$/);
      expect(o.title.trim().length, o.slug).toBeGreaterThan(2);
      expect(o.because.trim().length, o.slug).toBeGreaterThan(40);
    }
  });

  it("names no slug twice, across overrides, held and none", () => {
    const all = [
      ...file.overrides.map((o: { slug: string }) => o.slug),
      ...file._held.map((o: { slug: string }) => o.slug),
      ...file._none,
    ];
    expect(new Set(all).size).toBe(all.length);
  });

  it("says why each held candidate was not taken", () => {
    for (const h of file._held) expect(h.why_held.trim().length, h.slug).toBeGreaterThan(40);
  });
});
