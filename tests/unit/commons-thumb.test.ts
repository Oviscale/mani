import { describe, it, expect } from "vitest";
import { commonsThumb, displaySrc } from "@/lib/media/thumb";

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
