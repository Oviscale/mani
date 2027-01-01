import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { clampWidths, commonsSrcSet } from "@/lib/media/thumb";

const ORIG = "https://upload.wikimedia.org/wikipedia/commons/e/e6/Wunmi_Mosaku.jpg";

// Checked at the wire on 1 January 2027: Commons UPSCALES a thumbnail on request
// rather than refusing it. Asking for 1920px of a 149x302 original returns a real
// 1920x3892 JPEG of 587,103 bytes. So the page was downloading half a megabyte of
// interpolation to show 149 pixels of detail, on every one of the 59 entries whose
// image the hero scales more than twice.
//
// Thresholds are LITERALS here; a test that imports the constant it pins cannot
// fail when that constant changes.

describe("clampWidths", () => {
  it("drops every width whose bucket would exceed the original", () => {
    // 120, not 149. The URL builder rounds a bare 149 UP to the 250px bucket, so the
    // honest ceiling is the largest bucket that fits inside the original, not the
    // original's own width. Corrected 1 January 2027 after the first version of this
    // clamp still shipped a 250px request for a 149px original.
    expect(clampWidths([450, 900, 1800], 149)).toEqual([120]);
  });

  it("keeps the ladder intact when the original is larger than all of it", () => {
    expect(clampWidths([450, 900, 1800], 4000)).toEqual([450, 900, 1800]);
  });

  it("keeps the widths at or below the original and adds the original's own width", () => {
    // 960 wide: 450 is usable, 900 is usable, 1800 is not, and 960 itself is the
    // largest honest request.
    expect(clampWidths([450, 900, 1800], 960)).toEqual([450, 900, 960]);
  });

  it("returns a ladder for any original at or above the smallest bucket", () => {
    expect(clampWidths([450, 900, 1800], 20)).toEqual([20]);
    expect(clampWidths([], 500).length).toBeGreaterThan(0);
  });

  it("returns an EMPTY ladder only for an original narrower than every bucket", () => {
    // Under 20px no Commons rendition is honest, so the ladder is empty on purpose and
    // CommonsImage serves the original file instead. No published image is this small
    // (the narrowest is 149px), so this pins the boundary rather than a live case.
    expect(clampWidths([450, 900, 1800], 19)).toEqual([]);
    expect(clampWidths([450, 900, 1800], 20)).not.toEqual([]);
  });

  it("passes the ladder through unchanged when the intrinsic width is unknown", () => {
    // Null is "not resolved", not "tiny". Clamping on a guess would shrink a good
    // photograph; one of the 204 approved images has no resolved size.
    expect(clampWidths([450, 900, 1800], null)).toEqual([450, 900, 1800]);
    expect(clampWidths([450, 900, 1800], undefined)).toEqual([450, 900, 1800]);
    expect(clampWidths([450, 900, 1800], 0)).toEqual([450, 900, 1800]);
    expect(clampWidths([450, 900, 1800], Number.NaN)).toEqual([450, 900, 1800]);
  });

  it("de-duplicates so a clamped ladder cannot repeat one width", () => {
    // 500, not 900: a bare 900 is served as the 960px bucket, which a 900px original
    // cannot supply, so the ceiling falls to the 500px bucket below it.
    expect(clampWidths([900, 1800, 2400], 900)).toEqual([500]);
    // The row above does NOT exercise de-duplication: nothing is below the cap, so
    // `kept` is empty and there is no duplicate to remove. A mutant that dropped the
    // Set entirely survived because of that. The caller's own ladder is
    // [width/2, width, width*2], which repeats a width whenever width is small, so
    // this is reachable rather than theoretical.
    expect(clampWidths([900, 900, 1800], 1000)).toEqual([900, 960]);
    // Literal, not derived: an expectation computed the same way as the code under
    // test cannot fail when that code is wrong.
    expect(clampWidths([1, 1, 2], 1500)).toEqual([1, 2]);
  });

  it("CONTROL the clamped ladder produces a srcset that asks Commons for no upscale", () => {
    // The decisive end-to-end row: the 1920px bucket must not appear for a 149px
    // original, because that request is what returned 587 KB.
    const set = commonsSrcSet(ORIG, clampWidths([450, 900, 1800], 149));
    expect(set).not.toContain("1920px-");
    expect(set).not.toContain("960px-");
    // 250px- was asserted PRESENT here until 1 January 2027, so this control was
    // pinning the very upscale it is named after: Commons served 250x507 from the
    // 149px original. Every width in the set must now sit at or below 149.
    expect(set).not.toContain("250px-");
    expect(set).toContain("120px-");
    for (const [, w] of set.matchAll(/\/(\d+)px-/g)) expect(Number(w)).toBeLessThanOrEqual(149);
  });

  it("CONTROL a large original still gets its big buckets", () => {
    const set = commonsSrcSet(ORIG, clampWidths([450, 900, 1800], 4000));
    expect(set).toContain("1920px-");
  });
});

describe("the clamp is actually wired into what the page renders", () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const comp = strip(readFileSync("src/app/_components/CommonsImage.tsx", "utf8"));
  const page = strip(readFileSync("src/app/node/[slug]/page.tsx", "utf8"));

  it("CommonsImage clamps BOTH the srcset ladder and the single src", () => {
    // Bound to context in one match each on stripped source: a clamp that is
    // imported but never reaches the URLs is not a clamp.
    expect(comp).toMatch(/commonsSrcSet\(\s*original,\s*clampWidths\(/);
    expect(comp).toMatch(/clampWidths\(\[width\],\s*intrinsicWidth\)/);
    // The src falls back to the original when the clamped ladder is empty, so the
    // `failed` argument carries that case too.
    expect(comp).toMatch(/displaySrc\(original,\s*srcWidth,\s*failed \|\| clamped\.length === 0\)/);
  });

  it("the hero passes the entity's own stored width, not a constant", () => {
    expect(page).toMatch(/intrinsicWidth=\{entity\.media_width\}/);
  });

  it("the gallery passes each image's own width", () => {
    expect(page).toMatch(/intrinsicWidth=\{g\.width\}/);
  });
});
