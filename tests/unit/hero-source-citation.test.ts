// The hero image must show where it came from, not only who took it.
//
// The gallery figures render caption, credit and a "source" link. The hero
// rendered caption and credit and no link at all, because the page builds
// `extraImages` by dropping the gallery entry whose url IS the hero - so the one
// record carrying the hero's own source_url was filtered out before anything
// could read it.
//
// That was survivable while every image came from Wikimedia, where the credit
// names Commons implicitly. It is not survivable for the "attributed" class added
// on 2 January 2027, where an image is published precisely BECAUSE it carries a
// citation to the page it came from. An attributed hero with no visible source is
// the one thing that class must never produce.
import { describe, expect, it } from "vitest";
import { heroCredit } from "../../src/lib/media/hero-credit";

const HERO = "https://www.manchester.gov.uk/images/kath-locke-centre.jpg";
const PAGE = "https://www.manchester.gov.uk/info/200074/kath-locke-centre";

describe("heroCredit", () => {
  it("finds the source page of the gallery entry that is the hero", () => {
    const out = heroCredit(HERO, [
      { url: HERO, source_url: PAGE, attribution: "Manchester City Council" },
      { url: "https://example.org/other.jpg", source_url: "https://example.org/other" },
    ]);
    expect(out.sourceUrl).toBe(PAGE);
  });

  it("returns no source when the hero has no gallery entry", () => {
    const out = heroCredit(HERO, [{ url: "https://example.org/other.jpg", source_url: "https://example.org/other" }]);
    expect(out.sourceUrl).toBeNull();
  });

  it("returns no source when there is no hero", () => {
    expect(heroCredit(null, [{ url: HERO, source_url: PAGE }]).sourceUrl).toBeNull();
    expect(heroCredit("", [{ url: HERO, source_url: PAGE }]).sourceUrl).toBeNull();
  });

  it("refuses a source that is not a safe http(s) url", () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "not a url", ""]) {
      expect(heroCredit(HERO, [{ url: HERO, source_url: bad }]).sourceUrl).toBeNull();
    }
  });

  it("ignores a gallery that is not an array", () => {
    expect(heroCredit(HERO, null).sourceUrl).toBeNull();
    expect(heroCredit(HERO, undefined).sourceUrl).toBeNull();
    expect(heroCredit(HERO, "gallery" as unknown as []).sourceUrl).toBeNull();
  });

  // The hero is matched by its URL, so a gallery entry for a DIFFERENT image must
  // never lend the hero its citation. Without this the first gallery row would
  // become every hero's source.
  it("never takes the citation from a different image", () => {
    const out = heroCredit(HERO, [
      { url: "https://example.org/first.jpg", source_url: "https://example.org/first" },
      { url: HERO, source_url: PAGE },
    ]);
    expect(out.sourceUrl).toBe(PAGE);
  });
});
