import { describe, expect, it } from "vitest";
import { clampWidths, commonsSrcSet, displaySrc } from "@/lib/media/thumb";
import dimensions from "../fixtures/media-dimensions.json";

/**
 * The no-upscale contract, measured against every published image's real intrinsic
 * width rather than a hand-picked example.
 *
 * `clampWidths` caps a requested ladder at the original's own width, but the thumbnail
 * URL builder then snaps each width UP to the nearest Commons bucket. Capping at 149
 * and snapping up to 250 still asks Commons for 250x507 of interpolation from a 149px
 * original - so the clamp alone does not deliver the guarantee its own commit claimed.
 * These tests drive the real call-site ladders and parse the widths actually requested.
 *
 * The fixture is a snapshot of `entities.media_width`/`media_height` for every published
 * row with a resolved size (203 rows on 1 January 2027, 149px to 8570px wide). It is a
 * fixture, not a live query, so the suite never touches the database.
 */

const ORIGINAL = "https://upload.wikimedia.org/wikipedia/commons/1/12/Example_File.jpg";

/** Every pixel width a Commons thumbnail URL asks for, parsed back out of the URL. */
function requestedWidths(url: string): number[] {
  return [...url.matchAll(/\/(\d+)px-/g)].map((m) => Number(m[1]));
}

/** The hero call site: `width={900}`, so the ladder is half / intended / double. */
function heroRequests(intrinsicWidth: number): number[] {
  const srcWidth = clampWidths([900], intrinsicWidth).at(-1) ?? 900;
  const src = displaySrc(ORIGINAL, srcWidth, false);
  const srcSet = commonsSrcSet(ORIGINAL, clampWidths([450, 900, 1800], intrinsicWidth));
  return [...requestedWidths(src), ...requestedWidths(srcSet)];
}

/** The gallery call site: `width={500}`. */
function galleryRequests(intrinsicWidth: number): number[] {
  const srcWidth = clampWidths([500], intrinsicWidth).at(-1) ?? 500;
  const src = displaySrc(ORIGINAL, srcWidth, false);
  const srcSet = commonsSrcSet(ORIGINAL, clampWidths([250, 500, 1000], intrinsicWidth));
  return [...requestedWidths(src), ...requestedWidths(srcSet)];
}

describe("the parser this suite depends on", () => {
  it("reads every width out of a srcset and misses a URL that has none", () => {
    expect(
      requestedWidths(
        "https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/F.jpg/250px-F.jpg 250w, " +
          "https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/F.jpg/500px-F.jpg 500w",
      ),
    ).toEqual([250, 500]);
    expect(requestedWidths("https://upload.wikimedia.org/wikipedia/commons/1/12/F.jpg")).toEqual([]);
  });
});

describe("the dimension corpus", () => {
  it("is non-empty and every row carries a usable width", () => {
    expect(dimensions.length).toBeGreaterThan(100);
    for (const row of dimensions) {
      expect(row.width, row.slug).toBeGreaterThan(0);
      expect(Number.isFinite(row.width), row.slug).toBe(true);
    }
  });

  it("contains at least one original narrower than the smallest useful bucket step", () => {
    // Without such a row the no-upscale assertions below could pass vacuously.
    expect(dimensions.some((row) => row.width < 250)).toBe(true);
  });
});

describe("no published image is asked for more pixels than it holds", () => {
  it("holds at the hero call site for every published image", () => {
    const offenders = dimensions
      .map((row) => ({ slug: row.slug, width: row.width, asked: heroRequests(row.width) }))
      .filter((row) => row.asked.some((w) => w > row.width))
      .map((row) => `${row.slug} (${row.width}px) asked for ${row.asked.join(", ")}`);
    expect(offenders).toEqual([]);
  });

  it("holds at the gallery call site for every published image", () => {
    const offenders = dimensions
      .map((row) => ({ slug: row.slug, width: row.width, asked: galleryRequests(row.width) }))
      .filter((row) => row.asked.some((w) => w > row.width))
      .map((row) => `${row.slug} (${row.width}px) asked for ${row.asked.join(", ")}`);
    expect(offenders).toEqual([]);
  });

  it("never asks a 149px original for a larger rendition", () => {
    // File:Wunmi Mosaku.jpg, the narrowest original in the corpus. Measured at the wire
    // on 1 January 2027: a 250px request returned a real 250x507 JPEG.
    for (const asked of heroRequests(149)) expect(asked).toBeLessThanOrEqual(149);
    for (const asked of galleryRequests(149)) expect(asked).toBeLessThanOrEqual(149);
  });

  it("never asks an original sitting just below a bucket for the bucket above it", () => {
    // 1850 is under the 1920 bucket: capping at 1850 and snapping up reaches 1920.
    for (const asked of heroRequests(1850)) expect(asked).toBeLessThanOrEqual(1850);
  });

  it("still asks for a real thumbnail, not the full original, on a large photograph", () => {
    // The no-upscale rule must not degrade into "always serve the original".
    const asked = heroRequests(4000);
    expect(asked.length).toBeGreaterThan(0);
    expect(Math.max(...asked)).toBeLessThanOrEqual(2000);
  });
});
