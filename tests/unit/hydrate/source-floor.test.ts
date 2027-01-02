// The floor on how few sources an entry may be written from, and proof that
// build-prose.mjs reads it rather than carrying its own number.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MIN_SOURCES, enoughSources } from "../../../scripts/hydrate/source-floor.mjs";

describe("the source floor", () => {
  it("admits an entry at the floor and refuses one below it", () => {
    // Literals, not MIN_SOURCES: a test that reads the constant it pins cannot
    // fail when that constant moves.
    expect(enoughSources(3)).toBe(true);
    expect(enoughSources(4)).toBe(true);
    expect(enoughSources(40)).toBe(true);
    expect(enoughSources(2)).toBe(false);
    expect(enoughSources(1)).toBe(false);
    expect(enoughSources(0)).toBe(false);
  });

  it("refuses a count that is not a number", () => {
    for (const bad of [NaN, Infinity, -1, undefined, null, "6"]) {
      expect(enoughSources(bad as unknown as number)).toBe(false);
    }
  });

  it("is three", () => {
    expect(MIN_SOURCES).toBe(3);
  });

  // The writer must not carry a second copy of the number. This is the control
  // that catches the floor being changed here and left behind there.
  it("is the only place build-prose decides the floor", () => {
    const src = readFileSync(path.join("scripts", "hydrate", "build-prose.mjs"), "utf8")
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("//"))
      .join("\n");
    expect(src).toContain("enoughSources");
    expect(src).not.toMatch(/refs\.length\s*<\s*\d/);
  });
});
