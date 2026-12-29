import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * What the production build is allowed to print.
 *
 * Found by reading the Vercel build log for 17c5a60, not by review: every
 * deployment carried four `{"level":"error","msg":"some entries did not
 * hydrate"}` lines and three warnings, so every deploy looked errored in the
 * dashboard while being Ready. The error lines are correct behaviour from
 * scripts/hydrate.ts exercised by its own tests; the defect is that the build
 * gate echoed the whole captured test output into the build log.
 */
describe("the production build log", () => {
  const gate = readFileSync("scripts/ovi-build-gate.cjs", "utf8");
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
    engines?: { node?: string };
  };

  it("pins the Node major rather than floating above it", () => {
    // ">=24" makes Vercel warn on every build that it will auto-upgrade on the
    // next Node major, which also means the build is not reproducible.
    const node = pkg.engines?.node;
    expect(node, "package.json declares no Node engine").toBeDefined();
    expect(node, "a floating >= range auto-upgrades across major versions").not.toMatch(/^>=/);
    expect(node).toMatch(/^\d+\.x$/);
  });

  it("does not echo the whole passing test run into the build log", () => {
    // The guard that rejects a zero-test run still reads the captured output;
    // only the printing changes. Searching for the bare write is deliberate:
    // that one line put 1,100 test result lines into every deployment log.
    expect(gate).not.toMatch(/^\s*process\.stdout\.write\(out\);\s*$/m);
  });

  it("CONTROL still prints everything when the tests fail", () => {
    // Suppressing a failing run would be far worse than a noisy passing one.
    expect(gate).toMatch(/process\.stdout\.write\(String\(e\.stdout/);
  });

  it("CONTROL still refuses a run in which no tests ran", () => {
    expect(gate).toContain("no tests ran; production build blocked");
    expect(gate).toMatch(/No test files found/);
  });

  it("CONTROL still blocks the build when the tests fail", () => {
    expect(gate).toContain("tests failed; production build blocked");
  });
});
