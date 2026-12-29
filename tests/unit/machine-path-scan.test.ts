import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The CI gate that keeps a developer's own paths out of a public repository.
// Its pattern was equivalent to two LITERAL backslashes between the drive letter
// and "Users", so it could only match a path written with doubled separators and
// never the single-separator form this machine writes. The gate had never been
// able to fail for the thing it exists to catch.
//
// The pattern is read out of the workflow and run here, so this is the gate's
// own expression against known-bad and known-good input, not a grep for the text
// of the file.
//
// EVERY fixture below is ASSEMBLED from fragments and never written out. A test
// that proves the scan works must not itself contain the strings the scan
// forbids: the first version of this file carried six of them, including a real
// home directory, and `git grep --untracked -nE <the ci.yml pattern>` returned
// all six - so committing it would have turned the gate red on the commit that
// added it and published a developer's path to a public repo. Reproduce with
// that command; it must return nothing.
const workflow = readFileSync(".github/workflows/ci.yml", "utf8");

function scanPattern(): string {
  const line = /git grep -nE '([^']+)'/.exec(workflow)?.[1];
  if (!line) throw new Error("no machine-path pattern found in ci.yml");
  return line;
}

const SLASH = String.fromCharCode(47);
const BACKSLASH = String.fromCharCode(92);
const DRIVE = `C${String.fromCharCode(58)}`;
const USERS = ["U", "sers"].join("");

describe("the machine path scan can see a machine path", () => {
  const BAD: readonly (readonly [label: string, sample: string])[] = [
    ["a Windows path with single backslashes", `const p = "${DRIVE}${BACKSLASH}${USERS}${BACKSLASH}dev${BACKSLASH}Apps 2";`],
    ["a Windows path with forward slashes", `const p = "${DRIVE}${SLASH}${USERS}${SLASH}dev${SLASH}Apps 2";`],
    ["a macOS home directory", `const p = "${SLASH}${USERS}${SLASH}someone${SLASH}project";`],
    ["a Linux CI home directory", `const p = "${SLASH}home${SLASH}runner${SLASH}work";`],
    ["a macOS temp directory", `const p = "${SLASH}private${SLASH}var${SLASH}folders${SLASH}x";`],
  ];
  const GOOD: readonly (readonly [label: string, sample: string])[] = [
    ["a relative import", 'import x from "./relative/path";'],
    ["a repo-relative path", 'const p = "src/app/globals.css";'],
    ["the word Users in prose", `const name = "${USERS} and groups";`],
  ];

  it("finds the pattern in the workflow", () => {
    expect(scanPattern().length).toBeGreaterThan(10);
  });

  for (const [label, sample] of BAD) {
    it(`matches ${label}`, () => {
      expect(new RegExp(scanPattern()).test(sample), sample).toBe(true);
    });
  }

  for (const [label, sample] of GOOD) {
    it(`CONTROL leaves alone ${label}`, () => {
      expect(new RegExp(scanPattern()).test(sample), sample).toBe(false);
    });
  }

  it("CONTROL the pattern this replaced could NOT see a single-separator path", () => {
    // The rows above would pass against a pattern that is merely different. This
    // one fails if the retired expression is restored. Four backslashes in the
    // regex source is what the workflow's ERE meant: two literal backslashes.
    const retired = `([A-Za-z]:${BACKSLASH.repeat(4)}${USERS}${BACKSLASH.repeat(4)}|${SLASH}home${SLASH}|${SLASH}private${SLASH}var${SLASH})`;
    const windowsPath = `const p = "${DRIVE}${BACKSLASH}${USERS}${BACKSLASH}dev${BACKSLASH}Apps 2";`;
    expect(new RegExp(retired).test(windowsPath)).toBe(false);
    expect(new RegExp(scanPattern()).test(windowsPath)).toBe(true);
    // Ties the baseline to live source: the workflow must not be carrying the
    // retired expression under a different spelling.
    expect(scanPattern()).not.toBe(retired);
  });

  it("the scan reaches this file, so a machine path added here would be caught", () => {
    // The gate excludes package-lock.json, ci.yml and docs/evidence only. If a
    // future exclusion covered tests/, these fixtures would stop protecting
    // anything and a real path could be committed beside them.
    const step = workflow.slice(workflow.indexOf("Machine path scan"));
    const excludes = [...step.matchAll(/':\(exclude\)([^']+)'/g)].map((m) => m[1] ?? "").filter(Boolean);
    expect(excludes.length, "the scan declares no exclusions at all").toBeGreaterThan(0);
    expect(excludes).not.toContain("tests/**");
    for (const ex of excludes) expect("tests/unit/machine-path-scan.test.ts".startsWith(ex.replace(/\*+$/, ""))).toBe(false);
  });
});
