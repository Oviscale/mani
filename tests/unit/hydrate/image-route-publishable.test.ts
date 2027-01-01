// The Commons filename-search route cannot establish identity, and was publishing
// images of the wrong thing.
//
// Measured on 1 January 2027 over the 66 published entries with no image: the
// route returned 15 matches and, read one by one against the subject, about ten
// depict a different entity that merely shares words. "Ada Phillips", a Moss Side
// activist, matched "Dr. John & Elaine Phillips House NRHP 100004672 Ada County,
// ID". "Moss Side Baptist Church" matched "Page Moss Lane Baptist Church", in
// Liverpool. "Keith Stephens" matched a photograph of Stephen Curry. depicts()
// accepted them all because it asks only whether the label's words appear
// SOMEWHERE in the filename and description, in any roles.
//
// Requiring the label as a contiguous phrase keeps 4 of 15 and still admits
// "Roots Festival" matching "Goderich Celtic Roots Festival", in Ontario.
// Requiring a phrase AND a place word from the subject's location keeps 0 of 15.
// Two model families of different makers were asked and both said the same: the
// route should suggest to an editor, never publish. So it suggests.
//
// The evidence indicts this route alone: of the 15, 14 came from "commons search".
// The other routes - Wikidata P18, the article's lead, an article image, a Commons
// category - are an editor's choice about this subject, and produced the images
// already live.
import { describe, expect, it } from "vitest";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import path from "node:path";

const mod = await import(
  pathToFileURL(path.join(process.cwd(), "scripts", "hydrate", "image-routes.mjs")).href
) as {
  SUGGEST_ONLY: string[];
  publishableRoute: (route: string, allowSearchRoute?: boolean) => boolean;
};

describe("which routes may publish an image", () => {
  it("the filename-search route may not", () => {
    expect(mod.publishableRoute("commons search")).toBe(false);
  });

  it("an editor's choice may", () => {
    for (const route of ["wikidata P18", "article lead", "article image", "commons category"]) {
      expect(mod.publishableRoute(route)).toBe(true);
    }
  });

  it("geotagged proximity still may: it produced live images and is not implicated", () => {
    expect(mod.publishableRoute("geotagged nearby")).toBe(true);
  });

  it("the search route may publish only when asked for explicitly", () => {
    expect(mod.publishableRoute("commons search", true)).toBe(true);
  });

  it("an unknown route may not publish", () => {
    expect(mod.publishableRoute("something new")).toBe(false);
  });

  it("CONTROL: the suggest-only list is not empty and names the route", () => {
    expect(mod.SUGGEST_ONLY).toContain("commons search");
    expect(mod.SUGGEST_ONLY.length).toBeGreaterThan(0);
  });
});

describe("find-images.mjs asks before it accepts a candidate", () => {
  const src = readFileSync(path.join("scripts", "hydrate", "find-images.mjs"), "utf8");

  it("imports the predicate rather than keeping its own list", () => {
    // Imported dynamically, as every sibling module in this script is, so the
    // script still runs from any working directory.
    expect(src).toContain("image-routes.mjs");
    expect(src).toContain("const { publishableRoute } = await import(");
  });

  it("consults it on the line that chooses, before the break", () => {
    const consult = src.indexOf("publishableRoute(c.route");
    const choose = src.indexOf("chosen = {");
    expect(consult).toBeGreaterThan(-1);
    expect(choose).toBeGreaterThan(-1);
    expect(consult).toBeLessThan(choose);
  });

  it("records a suggestion instead of dropping it", () => {
    expect(src).toContain("suggested");
  });
});
