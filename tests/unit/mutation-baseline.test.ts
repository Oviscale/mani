// The mutation harnesses in this repository reported a score without ever
// checking that the pin passed against the unmutated file. On 1 January 2027
// mutate-prune-judged.mjs printed "24 mutants, 24 killed, 0 not killed" while
// the pin was red for an unrelated reason: every mutant "killed" because the
// suite failed whatever the source said.
//
// These rows are recorded vitest output, not live runs. The integration control
// was run once by hand - assertGreenBaseline against a pin path that matches no
// file exits 1 with "BASELINE RED" - and is not repeated here, because it spawns
// vitest from inside vitest.
import { describe, expect, it } from "vitest";
import { isGreen } from "../../scripts/mutation-baseline.mjs";

const GREEN = " Test Files  1 passed (1)\n      Tests  44 passed (44)";
const RED = " Test Files  1 failed (1)\n      Tests  1 failed | 43 passed (44)";
const MIXED = " Test Files  1 failed | 2 passed (3)\n      Tests  2 failed | 50 passed (52)";
const NONE = "No test files found, exiting with code 1";

describe("a mutation score is refused unless the baseline passes", () => {
  it("a passing run is green", () => {
    expect(isGreen(GREEN)).toBe(true);
  });

  it("a failing run is not green", () => {
    expect(isGreen(RED)).toBe(false);
  });

  it("a run with both failed and passed files is not green", () => {
    expect(isGreen(MIXED)).toBe(false);
  });

  it("a run that collected no tests is not green", () => {
    expect(isGreen(NONE)).toBe(false);
  });

  it("CONTROL: the samples differ, so this is not matching one string four times", () => {
    expect(new Set([GREEN, RED, MIXED, NONE]).size).toBe(4);
  });
});

describe("every mutation harness calls the gate", () => {
  const HARNESSES = [
    "scripts/hydrate/mutate-prune-judged.mjs",
    "scripts/hydrate/mutate-judge-parse.mjs",
    "scripts/hydrate/mutate-judge-window.mjs",
    "scripts/mutate-correction-apply.mjs",
  ];

  it.each(HARNESSES)("%s asserts a green baseline before it mutates", async (file) => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(file, "utf8");
    const call = src.indexOf("assertGreenBaseline({");
    const loop = src.indexOf("for (const [why, apply] of MUTANTS)");
    expect(call).toBeGreaterThan(-1);
    expect(loop).toBeGreaterThan(-1);
    // Literal source order: the gate runs before the first mutation, not after.
    expect(call).toBeLessThan(loop);
  });

  // Negative control: the detector is a source search, so it must not match a
  // file that does not call the gate. Without this row the four rows above
  // would pass just as well against a search that matched anything.
  it("does not match a script that is not a mutation harness", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("scripts/hydrate/batch.mjs", "utf8");
    expect(src.includes("assertGreenBaseline({")).toBe(false);
    expect(src.includes("for (const [why, apply] of MUTANTS)")).toBe(false);
  });
});
