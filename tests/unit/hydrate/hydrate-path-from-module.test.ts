// A pipeline script must resolve the repository's own source from its own
// location, never from the working directory.
//
// Phase 2.3 found this the hard way: prune-judged.mjs was run from a temp
// directory, as a caller with data elsewhere would, and validate-prose.mjs threw
// ERR_MODULE_NOT_FOUND for
// "<tmp>/src/lib/content/hydration-grade.ts" - a path built from process.cwd().
// Four scripts did it: validate-prose, grade-live, audit-licences and worklist.
// The failure is loud when the file is absent and silent when a different
// repository happens to sit at the cwd.
//
// An OUTPUT path from the cwd is fine and is not what this bans - build-manifests
// writes data/manifests relative to where it is run on purpose.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const HYDRATE = path.join(process.cwd(), "scripts", "hydrate");
const SELF = "hydrate-path-from-module.test.ts";

// Comments are stripped first. The paragraph above quotes the very idiom this
// searches for, and a sweep that matches its own explanation reports a defect
// that is not there.
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

const FILES = readdirSync(HYDRATE).filter((f) => f.endsWith(".mjs"));

// An import whose specifier is built from the working directory.
const CWD_IMPORT = /import\s*\(\s*[^)]*process\.cwd\(\)[^)]*\)/;

describe("the sweep can find something", () => {
  it("has a corpus", () => {
    expect(FILES.length).toBeGreaterThan(20);
  });

  it("POSITIVE CONTROL: matches a line that does resolve an import from the cwd", () => {
    const sample = 'const { gradeHydration } = await import(pathToFileURL(process.cwd() + "/src/x.ts").href);';
    expect(CWD_IMPORT.test(stripComments(sample))).toBe(true);
  });

  it("NEGATIVE CONTROL: does not match an output path built from the cwd", () => {
    const sample = 'const root = path.resolve(process.cwd(), "data/manifests");';
    expect(CWD_IMPORT.test(stripComments(sample))).toBe(false);
  });

  it("NEGATIVE CONTROL: does not match an import resolved from this file", () => {
    const sample = 'await import(pathToFileURL(fileURLToPath(new URL("../../src/x.ts", import.meta.url))).href);';
    expect(CWD_IMPORT.test(stripComments(sample))).toBe(false);
  });

  it("does match itself, and is excluded by name rather than by loosening", () => {
    // This file carries the positive-control sample as a string literal, so the
    // pattern matches it and stripping comments does not help. The rule is to
    // exclude the detector by name, never to weaken the pattern until it misses
    // its own sample - a pattern that cannot match its own control is a dead
    // detector. The exclusion here is structural: the corpus is scripts/hydrate
    // and this file is not in it. Asserted, so a move into that directory fails
    // loudly instead of reporting itself as a defect.
    const self = readFileSync(path.join(process.cwd(), "tests", "unit", "hydrate", SELF), "utf8");
    expect(CWD_IMPORT.test(stripComments(self))).toBe(true);
    expect(FILES).not.toContain(SELF);
  });
});

describe("no hydrate script imports repository source from the working directory", () => {
  it.each(FILES)("%s", (file) => {
    const src = stripComments(readFileSync(path.join(HYDRATE, file), "utf8"));
    expect(CWD_IMPORT.test(src)).toBe(false);
  });
});
