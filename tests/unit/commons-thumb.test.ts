import { describe, it, expect } from "vitest";
import { commonsThumb, commonsSrcSet, displaySrc, imageFailed } from "@/lib/media/thumb";

const ORIG = "https://upload.wikimedia.org/wikipedia/commons/1/12/Chetham%27s_Library_2015_1.jpg";

describe("commonsThumb", () => {
  it("rewrites a canonical Commons file URL to the thumbnail service at a standard bucket width", () => {
    // 960 is a standard $wgThumbnailSteps bucket, so it is emitted unchanged.
    expect(commonsThumb(ORIG, 960)).toBe(
      "https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/Chetham%27s_Library_2015_1.jpg/960px-Chetham%27s_Library_2015_1.jpg",
    );
  });

  it("keeps the URL-encoded filename intact in both the path and the (snapped) width suffix", () => {
    const out = commonsThumb(ORIG, 400);
    expect(out).toContain("/thumb/1/12/Chetham%27s_Library_2015_1.jpg/");
    // 400 is not a bucket; it snaps up to 500.
    expect(out.endsWith("/500px-Chetham%27s_Library_2015_1.jpg")).toBe(true);
  });

  it("appends .png to the width suffix for SVG sources (Commons renders SVG thumbs as PNG)", () => {
    const svg = "https://upload.wikimedia.org/wikipedia/commons/a/ab/Example_logo.svg";
    // 320 snaps up to the 330 bucket.
    expect(commonsThumb(svg, 320)).toBe(
      "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Example_logo.svg/330px-Example_logo.svg.png",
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

  // Wikimedia now rejects non-standard thumbnail widths with HTTP 400 ("Use thumbnail
  // sizes listed on https://w.wiki/GHai"). Only the $wgThumbnailSteps buckets render:
  // 20, 40, 60, 120, 250, 330, 500, 960, 1280, 1920, 3840. commonsThumb must snap the
  // requested width UP to the nearest allowed bucket so the thumbnail service accepts it.
  it("snaps a non-standard width UP to the nearest allowed Commons bucket", () => {
    expect(commonsThumb(ORIG, 400).endsWith("/500px-Chetham%27s_Library_2015_1.jpg")).toBe(true);
    expect(commonsThumb(ORIG, 900).endsWith("/960px-Chetham%27s_Library_2015_1.jpg")).toBe(true);
    expect(commonsThumb(ORIG, 50).endsWith("/60px-Chetham%27s_Library_2015_1.jpg")).toBe(true);
    expect(commonsThumb(ORIG, 800).endsWith("/960px-Chetham%27s_Library_2015_1.jpg")).toBe(true);
  });

  it("leaves a width that is already a standard bucket unchanged", () => {
    expect(commonsThumb(ORIG, 500).endsWith("/500px-Chetham%27s_Library_2015_1.jpg")).toBe(true);
    expect(commonsThumb(ORIG, 250).endsWith("/250px-Chetham%27s_Library_2015_1.jpg")).toBe(true);
  });

  it("caps a width above the largest bucket at the largest bucket (3840)", () => {
    expect(commonsThumb(ORIG, 5000).endsWith("/3840px-Chetham%27s_Library_2015_1.jpg")).toBe(true);
  });
});

describe("commonsSrcSet", () => {
  it("builds a srcset of snapped buckets with correct width descriptors", () => {
    const out = commonsSrcSet(ORIG, [250, 500]);
    expect(out).toBe(`${commonsThumb(ORIG, 250)} 250w, ${commonsThumb(ORIG, 500)} 500w`);
  });

  it("snaps each requested width to its bucket in the descriptor too", () => {
    // 400 -> 500 bucket; the descriptor reflects the SNAPPED width actually served.
    const out = commonsSrcSet(ORIG, [400]);
    expect(out).toBe(`${commonsThumb(ORIG, 400)} 500w`);
  });

  it("de-duplicates widths that snap to the same bucket", () => {
    // 250 and 300 both snap... 250->250, 300->330; 251->330 and 300->330 collapse.
    const out = commonsSrcSet(ORIG, [251, 300]);
    expect(out).toBe(`${commonsThumb(ORIG, 330)} 330w`);
  });

  it("returns empty string for a null/empty original", () => {
    expect(commonsSrcSet(null, [250, 500])).toBe("");
    expect(commonsSrcSet("", [250])).toBe("");
  });

  it("passes a non-Commons host through as a single candidate (no width descriptor games)", () => {
    const other = "https://example.org/x.jpg";
    // commonsThumb returns the URL unchanged for non-Commons; srcset still lists it per width.
    expect(commonsSrcSet(other, [500])).toBe(`${other} 500w`);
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
