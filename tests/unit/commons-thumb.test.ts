import { describe, it, expect } from "vitest";
import { commonsThumb, displaySrc, imageFailed } from "@/lib/media/thumb";

const ORIG = "https://upload.wikimedia.org/wikipedia/commons/1/12/Chetham%27s_Library_2015_1.jpg";

describe("commonsThumb", () => {
  it("rewrites a canonical Commons file URL to the thumbnail service at the given width", () => {
    expect(commonsThumb(ORIG, 800)).toBe(
      "https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/Chetham%27s_Library_2015_1.jpg/800px-Chetham%27s_Library_2015_1.jpg",
    );
  });

  it("keeps the URL-encoded filename intact in both the path and the width suffix", () => {
    const out = commonsThumb(ORIG, 400);
    expect(out).toContain("/thumb/1/12/Chetham%27s_Library_2015_1.jpg/");
    expect(out.endsWith("/400px-Chetham%27s_Library_2015_1.jpg")).toBe(true);
  });

  it("appends .png to the width suffix for SVG sources (Commons renders SVG thumbs as PNG)", () => {
    const svg = "https://upload.wikimedia.org/wikipedia/commons/a/ab/Example_logo.svg";
    expect(commonsThumb(svg, 320)).toBe(
      "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Example_logo.svg/320px-Example_logo.svg.png",
    );
  });

  it("passes through a URL that is already a thumbnail (no double-rewrite)", () => {
    const thumb = "https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/X.jpg/640px-X.jpg";
    expect(commonsThumb(thumb, 800)).toBe(thumb);
  });

  it("passes through non-Commons hosts unchanged", () => {
    const other = "https://example.org/some/image.jpg";
    expect(commonsThumb(other, 800)).toBe(other);
  });

  it("passes through a null/empty/invalid input without throwing", () => {
    expect(commonsThumb("", 800)).toBe("");
    expect(commonsThumb(null, 800)).toBe("");
    expect(commonsThumb("not a url", 800)).toBe("not a url");
  });

  it("clamps a non-positive width to a sane minimum rather than emitting 0px", () => {
    const out = commonsThumb(ORIG, 0);
    expect(out).not.toContain("/0px-");
  });
});

describe("displaySrc", () => {
  it("shows the thumbnail when the thumbnail has not failed", () => {
    expect(displaySrc(ORIG, 800, false)).toBe(commonsThumb(ORIG, 800));
    expect(displaySrc(ORIG, 800, false)).toContain("/thumb/");
  });

  it("falls back to the original once the thumbnail has failed", () => {
    expect(displaySrc(ORIG, 800, true)).toBe(ORIG);
  });

  it("returns empty string for a missing original regardless of failure flag", () => {
    expect(displaySrc(null, 800, false)).toBe("");
    expect(displaySrc("", 800, true)).toBe("");
  });
});

describe("imageFailed (fallback trigger)", () => {
  // Regression guard for CommonsImage: a thumbnail that failed to load — including a
  // failure before React hydrated, where the error event is never delivered — settles
  // as complete with a zero natural width. That exact state must trigger the fallback.
  it("is true when the image has settled with no pixels (the broken/throttled case)", () => {
    expect(imageFailed(true, 0)).toBe(true);
  });

  it("is false while the image is still loading (do not fall back prematurely)", () => {
    expect(imageFailed(false, 0)).toBe(false);
  });

  it("is false when the image loaded with real pixels", () => {
    expect(imageFailed(true, 644)).toBe(false);
    expect(imageFailed(false, 644)).toBe(false);
  });

  it("drives displaySrc from the thumbnail to the original on failure", () => {
    const failed = imageFailed(true, 0);
    expect(displaySrc(ORIG, 900, failed)).toBe(ORIG);
    const ok = imageFailed(true, 900);
    expect(displaySrc(ORIG, 900, ok)).toContain("/thumb/");
  });
});
