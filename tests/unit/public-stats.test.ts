import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PUBLIC_STATS, PUBLIC_STAT_KEYS, SOURCING_STAT_AVAILABLE } from "@/lib/stats/public-stats";

const hero = readFileSync("src/app/_components/LandingHero.tsx", "utf8");

describe("public statistics", () => {
  it("declares a query for every figure", () => {
    for (const key of PUBLIC_STAT_KEYS) {
      expect(PUBLIC_STATS[key].sql.length).toBeGreaterThan(10);
    }
  });

  it("renders no hero label that is not read from this module", () => {
    // Stricter than checking the text matches: the hero may not hold a label
    // string at all. A hardcoded tile is how "Written & cited" survived beside
    // a query that did not measure citation.
    const rendered = Array.from(hero.matchAll(/<dd>([^<]+)<\/dd>/g)).map((m) => (m[1] ?? "").trim());
    expect(rendered.length).toBeGreaterThan(0);
    for (const cell of rendered) {
      expect(cell).toMatch(/^\{PUBLIC_STATS\.(\w+)\.label\}$/);
      const key = cell.replace(/^\{PUBLIC_STATS\.(\w+)\.label\}$/, "$1");
      expect(PUBLIC_STAT_KEYS).toContain(key);
    }
  });

  it("CONTROL a hardcoded tile is detected", () => {
    // Proves the test above can fail.
    const fake = "<dl><div><dt>270</dt><dd>Written &amp; cited</dd></div></dl>";
    const cells = Array.from(fake.matchAll(/<dd>([^<]+)<\/dd>/g)).map((m) => (m[1] ?? "").trim());
    expect(cells[0]).not.toMatch(/^\{PUBLIC_STATS\.(\w+)\.label\}$/);
  });

  it("CONTROL the retired label is gone from the hero", () => {
    // It claimed citation; the query behind it only measured that a summary
    // existed, so it equalled the entry count on every render.
    expect(hero).not.toContain("Written &amp; cited");
    expect(hero).not.toContain("Written & cited");
  });

  it("CONTROL the hero no longer claims every entry is traced to a source", () => {
    expect(hero).not.toContain("every entry traced back to a real source");
  });

  it("records what the written-up figure does not mean", () => {
    expect(PUBLIC_STATS.writtenUp.doesNotMean).toContain("hydrated_at");
  });

  it("makes no sourcing claim while the schema cannot support one", () => {
    expect(SOURCING_STAT_AVAILABLE).toBe(false);
    for (const key of PUBLIC_STAT_KEYS) {
      expect(PUBLIC_STATS[key].label.toLowerCase()).not.toContain("sourced");
      expect(PUBLIC_STATS[key].label.toLowerCase()).not.toContain("cited");
    }
  });
});
