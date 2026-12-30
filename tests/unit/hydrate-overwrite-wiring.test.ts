// That the two apply loops actually consult the overwrite guard.
//
// Neither loop can be unit-tested: both open a database connection on the line
// above. So the pin is on the source text, and it is ONE match per script that
// binds the read, the verdict and the skip together — three separate substring
// assertions would each survive the others being deleted, which is how a green
// suite came to sit over a guard that was not wired to anything.
//
// The comment beside each guard is not the control. This file is.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(path.resolve(process.cwd(), p), "utf8").replace(/\r\n/g, "\n");
// Comments are stripped before matching, so the explanation of a guard can never
// be what satisfies the assertion that the guard exists.
const stripComments = (src: string) => src.replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

describe("scripts/hydrate-text.mjs", () => {
  const src = stripComments(read("scripts/hydrate-text.mjs"));

  it("reads the held row, takes a verdict and skips, in one unbroken block", () => {
    expect(src).toMatch(
      /select summary, references_json from entities where slug = \$1[\s\S]{0,400}?textWriteVerdict\([\s\S]{0,300}?if \(!verdict\.write && !replace\)[\s\S]{0,200}?continue;/,
    );
  });

  it("passes the held values to the verdict, not the candidate's own", () => {
    expect(src).toMatch(/\{ summary: held\.summary, references: held\.references_json \}/);
  });

  it("reads the row before opening the transaction, so a skip needs no rollback", () => {
    const readAt = src.indexOf("select summary, references_json");
    const beginAt = src.indexOf('await client.query("BEGIN")');
    expect(readAt).toBeGreaterThan(-1);
    expect(beginAt).toBeGreaterThan(readAt);
  });

  it("gates the override on an explicit flag", () => {
    expect(src).toContain('const replace = process.argv.includes("--replace");');
  });
});

describe("scripts/hydrate-image.ts", () => {
  const src = stripComments(read("scripts/hydrate-image.ts"));

  it("reads the held row, takes a verdict and skips, in one unbroken block", () => {
    expect(src).toMatch(
      /select media_url, media_state, gallery from entities where slug = \$1[\s\S]{0,500}?imageWriteVerdict\([\s\S]{0,200}?if \(!verdict\.write && !replace\)[\s\S]{0,250}?continue;/,
    );
  });

  it("gates the override on an explicit flag", () => {
    expect(src).toContain('const replace = process.argv.includes("--replace");');
  });

  it("records in the ledger which source page the image came from", () => {
    expect(src).toMatch(/source \$\{a\.record\.source_url\}/);
  });
});

describe("control: the pins fail when the guard is removed", () => {
  // Removing the guard from either script leaves the rest of the file intact, so
  // this is exactly the edit a reviewer would make to test the suite. If these
  // mutated sources still matched, the patterns above would be decorative.
  const textSrc = stripComments(read("scripts/hydrate-text.mjs"));
  const imageSrc = stripComments(read("scripts/hydrate-image.ts"));
  const PATTERN_TEXT = /select summary, references_json from entities where slug = \$1[\s\S]{0,400}?textWriteVerdict\([\s\S]{0,300}?if \(!verdict\.write && !replace\)[\s\S]{0,200}?continue;/;
  const PATTERN_IMAGE = /select media_url, media_state, gallery from entities where slug = \$1[\s\S]{0,500}?imageWriteVerdict\([\s\S]{0,200}?if \(!verdict\.write && !replace\)[\s\S]{0,250}?continue;/;

  it("a text loop that drops the continue no longer matches", () => {
    // replaceAll, not replace: the script has three earlier `continue;` statements
    // in its argument parser and its reference loop, so replacing only the first
    // left the guard's own untouched and this control passed while proving nothing.
    expect(PATTERN_TEXT.test(textSrc.replaceAll("continue;", "/* removed */"))).toBe(false);
  });

  it("a text loop that drops the verdict call no longer matches", () => {
    expect(PATTERN_TEXT.test(textSrc.replace("textWriteVerdict(", "noop("))).toBe(false);
  });

  it("an image loop that drops the verdict call no longer matches", () => {
    expect(PATTERN_IMAGE.test(imageSrc.replace("imageWriteVerdict(", "noop("))).toBe(false);
  });

  it("an image loop that writes unconditionally no longer matches", () => {
    expect(PATTERN_IMAGE.test(imageSrc.replace("if (!verdict.write && !replace)", "if (false)"))).toBe(false);
  });
});
