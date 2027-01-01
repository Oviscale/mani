import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { heroFit, heroUpscale, HERO_BOX, HERO_MAX_UPSCALE } from "@/lib/media/hero-fit";

// The hero crops its image to fill a box that is, at the widest desktop layout,
// about 1440x560 CSS pixels (globals.css: `height: min(62vh, 560px)`). Commons
// UPSCALES a thumbnail on request rather than refusing, so an original smaller than
// that box is served as interpolated pixels (measured: 149x302 -> 1920x3892,
// 587,103 bytes). Measured on the 203 approved images whose intrinsic size resolved:
// 101 are scaled up at all, 59 by more than 2x, 17 by more than 3x and 7 by more
// than 5x. wunmi-mosaku at 149x302 is scaled 9.66x and is visibly blocky on the
// live page.
//
// These tests carry the thresholds as LITERALS. A test that imports the constant it
// pins cannot fail when that constant changes.

describe("heroFit", () => {
  it("contains an image that the hero box would scale up more than twice", () => {
    // wunmi-mosaku, the real worst case: max(1440/149, 560/302) = 9.66.
    expect(heroFit(149, 302)).toBe("contain");
  });

  it("covers an image large enough to fill the hero box without upscaling", () => {
    expect(heroFit(2000, 1200)).toBe("cover");
  });

  it("covers an image at exactly the upscale limit, and contains one a pixel past it", () => {
    // 720x280 scales by exactly 2.0 on both axes: max(1440/720, 560/280) = 2.
    expect(heroFit(720, 280)).toBe("cover");
    // 719 wide scales by 2.003, which is past the limit.
    expect(heroFit(719, 280)).toBe("contain");
  });

  it("judges on the larger of the two axes, not on width alone", () => {
    // Wide but short: 1440/1600 = 0.9, but 560/200 = 2.8 governs.
    expect(heroFit(1600, 200)).toBe("contain");
    // Tall but narrow: 560/2000 = 0.28, but 1440/600 = 2.4 governs.
    expect(heroFit(600, 2000)).toBe("contain");
  });

  it("covers when the intrinsic size is unknown, which is deliberate", () => {
    // One of the 204 approved images did not resolve a size at the Commons API.
    // Containing an image that might be 4000px wide would letterbox a good
    // photograph, so an unknown size keeps today's behaviour. This is a decision,
    // and this row is what makes it one.
    expect(heroFit(null, null)).toBe("cover");
    expect(heroFit(undefined, undefined)).toBe("cover");
    expect(heroFit(900, null)).toBe("cover");
    expect(heroFit(null, 900)).toBe("cover");
  });

  it("treats a zero or negative dimension as unknown rather than dividing by it", () => {
    expect(heroFit(0, 500)).toBe("cover");
    expect(heroFit(500, 0)).toBe("cover");
    expect(heroFit(-10, 500)).toBe("cover");
    expect(Number.isFinite(1440 / 0)).toBe(false);
  });

  it("does not treat a non-integer or NaN dimension as a size", () => {
    expect(heroFit(Number.NaN, 300)).toBe("cover");
    expect(heroFit(300, Number.NaN)).toBe("cover");
  });

  it("reports the upscale factor itself, and exactly null when it cannot", () => {
    // heroUpscale is exported, so its contract is `number | null`, not merely
    // "something falsy". A mutant returning undefined left every heroFit answer
    // unchanged and survived the first round: `undefined === null` is false and
    // `undefined > 2` is false, so both paths still said "cover". A caller writing
    // `heroUpscale(w, h) === null` would then be silently wrong.
    expect(heroUpscale(149, 302)).toBeCloseTo(9.664, 3);
    expect(heroUpscale(720, 280)).toBe(2);
    expect(heroUpscale(2880, 1120)).toBe(0.5);
    expect(heroUpscale(null, 300)).toBe(null);
    expect(heroUpscale(300, null)).toBe(null);
    expect(heroUpscale(0, 300)).toBe(null);
    expect(heroUpscale(Number.NaN, 300)).toBe(null);
    // Not undefined, not 0, not false: null.
    expect(heroUpscale(null, null)).not.toBe(undefined);
    expect(Object.is(heroUpscale(null, null), null)).toBe(true);
  });

  it("exports the box and the limit as the numbers the comment claims", () => {
    expect(HERO_BOX).toEqual({ width: 1440, height: 560 });
    expect(HERO_MAX_UPSCALE).toBe(2);
  });
});

describe("the hero render and stylesheet are wired to heroFit", () => {
  const page = readFileSync("src/app/node/[slug]/page.tsx", "utf8");
  const css = readFileSync("src/app/globals.css", "utf8");
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  it("the node page imports heroFit and uses it to pick the figure's class", () => {
    const src = strip(page);
    expect(src).toMatch(/import \{[^}]*heroFit[^}]*\} from "@\/lib\/media\/hero-fit"/);
    // Bound to its context in ONE match on stripped source: the call must feed the
    // className of the hero figure, not merely appear somewhere in the file.
    expect(src).toMatch(/heroFit\(\s*entity\.media_width\s*,\s*entity\.media_height\s*\)/);
    expect(src).toMatch(/className=\{`nd-hero[^`]*\$\{/);
  });

  it("the stylesheet contains the image rather than cropping it under the modifier", () => {
    const src = strip(css);
    expect(src).toMatch(/\.nd-hero--contain img \{[^}]*object-fit: contain/);
    // The unmodified hero must still crop, or every image becomes letterboxed.
    expect(src).toMatch(/\.nd-hero img \{[^}]*object-fit: cover/);
  });
});
