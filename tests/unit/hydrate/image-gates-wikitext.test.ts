// A Commons description that is really a stylesheet is not alt text.
//
// Found on 1 January 2027 by looking at the LIVE page in real Chrome, after a
// fetch-and-parse sweep of the same pages reported every gallery clean. Three
// images on manchester-town-hall reached production with this as their alt:
//
//   TOWN HALL .mw-parser-output .messagebox{margin:4px 0;width:auto;border-collapse:...
//
// The Commons ImageDescription field held the raw wikitext of a template,
// including its inline CSS, and nothing in the pipeline looked at the SHAPE of
// the text. A screen reader reads that aloud. It is published, so it is a live
// accessibility defect, not a formatting preference.
//
// The existing gates each catch a different wrong shape - BOILERPLATE catches
// text about the upload, isCatalogueRecord catches an archive field dump,
// NON_LATIN catches the wrong script. This is the fourth: markup that was never
// prose.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { isMarkupNotProse, stripWikitext } from "../../../scripts/hydrate/image-gates.mjs";

// The exact string that reached production, truncated to the part that matters.
const LIVE_DEFECT = "TOWN HALL .mw-parser-output .messagebox{margin:4px 0;width:auto;border-collapse:collapse}";

describe("isMarkupNotProse", () => {
  it("rejects the description that actually shipped", () => {
    expect(isMarkupNotProse(LIVE_DEFECT)).toBe(true);
  });

  it("rejects a CSS rule block on its own", () => {
    expect(isMarkupNotProse(".thumb{width:220px;float:right}")).toBe(true);
  });

  it("rejects a wiki template call", () => {
    expect(isMarkupNotProse("{{Information|description=A hall}}")).toBe(true);
  });

  it("rejects an HTML tag", () => {
    expect(isMarkupNotProse('A hall <div class="x">and more</div>')).toBe(true);
  });

  it("rejects a parser-output class name even with no braces", () => {
    expect(isMarkupNotProse("mw-parser-output hatnote")).toBe(true);
  });

  // Controls. A gate that rejects everything is not a gate, and these are real
  // descriptions from this corpus.
  it("accepts a real description", () => {
    expect(isMarkupNotProse("Manchester Town Hall seen from Lloyd Street, Manchester, England")).toBe(false);
  });

  it("accepts a description containing a brace-free chemical or maths expression", () => {
    expect(isMarkupNotProse("A statue of James Joule in the Manchester Town Hall, 2005-10-20")).toBe(false);
  });

  it("accepts an apostrophe and a comma-heavy caption", () => {
    expect(isMarkupNotProse("The relocated Cenotaph with the eastern facade of Manchester's Town Hall behind it")).toBe(false);
  });

  it("treats empty and whitespace as not-prose rather than throwing", () => {
    expect(isMarkupNotProse("")).toBe(true);
    expect(isMarkupNotProse("   ")).toBe(true);
    expect(isMarkupNotProse(null as unknown as string)).toBe(true);
  });
});

describe("stripWikitext", () => {
  // Salvage before rejection: most of these descriptions have a usable sentence
  // in front of the markup. "TOWN HALL" is what survives the live defect, and a
  // two-word shout is not a description, so the caller still has to decide.
  it("keeps the prose that precedes a CSS block", () => {
    expect(stripWikitext(LIVE_DEFECT)).toBe("TOWN HALL");
  });

  it("removes a template call and keeps its description text", () => {
    expect(stripWikitext("{{Information|x}} Manchester Town Hall at night")).toBe("Manchester Town Hall at night");
  });

  it("removes HTML tags and keeps the words", () => {
    expect(stripWikitext("<b>Manchester</b> Town Hall")).toBe("Manchester Town Hall");
  });

  it("leaves a clean description exactly as it was", () => {
    const clean = "A statue of John Dalton in the Manchester Town Hall";
    expect(stripWikitext(clean)).toBe(clean);
  });

  it("collapses the whitespace a strip leaves behind", () => {
    expect(stripWikitext("A hall <div>  </div>  and   more")).toBe("A hall and more");
  });
});

// A comment is not a control: assert the gate is actually WIRED into the two
// manifest builders, against their live source with comments stripped.
describe("the builders use it", () => {
  const strip = (f: string) => readFileSync(path.join(process.cwd(), "scripts", "hydrate", f), "utf8")
    .replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

  it("build-gallery.mjs imports and calls it", () => {
    const code = strip("build-gallery.mjs");
    expect(code).toMatch(/isMarkupNotProse|stripWikitext/);
  });

  it("build-image-manifest.mjs imports and calls it", () => {
    const code = strip("build-image-manifest.mjs");
    expect(code).toMatch(/isMarkupNotProse|stripWikitext/);
  });

  it("image-gates.mjs exports both", () => {
    const code = strip("image-gates.mjs");
    expect(code).toMatch(/export\s*\{[^}]*isMarkupNotProse[^}]*\}/);
    expect(code).toMatch(/export\s*\{[^}]*stripWikitext[^}]*\}/);
  });
});
