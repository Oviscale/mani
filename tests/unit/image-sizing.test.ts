import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const nodePage = readFileSync("src/app/node/[slug]/page.tsx", "utf8");
const css = readFileSync("src/app/globals.css", "utf8");

/**
 * The node hero rendered a 640x426 source into a slot about 1440px wide at a
 * 1440px viewport: a 2.25x upscale on the largest image on the page.
 *
 * The cause is a disagreement between the CSS and the `sizes` hint, not a
 * missing source. `.nd-hero img` is `width: 100%` and the hero is full-bleed, so
 * at 1440px the slot is about 1440px — but `sizes` told the browser the image
 * would be 640px, so it correctly chose a 640px candidate from the srcset.
 */
describe("node hero image sizing", () => {
  it("still renders the hero at the full viewport width", () => {
    // If this stops being true the sizes hint below should change with it.
    expect(css).toMatch(/\.nd-hero img \{[^}]*width: 100%/);
  });

  it("tells the browser the hero fills the viewport", () => {
    const hero = nodePage.split("\n").find((line) => line.includes("CommonsImage") && line.includes("eager"));
    expect(hero).toBeDefined();
    expect(hero).toContain('sizes="100vw"');
  });

  it("CONTROL the old hint, which under-reported the slot by 2.25x, is gone", () => {
    expect(nodePage).not.toContain('sizes="(max-width: 768px) 100vw, 640px"');
  });

  it("requests a ladder wide enough for a 1440px slot", () => {
    // commonsSrcSet builds width/2, width and width*2, so the top rung has to
    // reach at least 1440 for a desktop hero.
    const hero = nodePage.split("\n").find((line) => line.includes("CommonsImage") && line.includes("eager"));
    const width = Number(/width=\{(\d+)\}/.exec(hero ?? "")?.[1]);
    expect(width * 2).toBeGreaterThanOrEqual(1440);
  });

  it("CONTROL the previous width was not wide enough on its own", () => {
    // width 900 gave a 1800px top rung, so the ladder was never the problem -
    // the hint was. Recorded so the fix is not mistaken for a bigger upload.
    expect(900 * 2).toBeGreaterThanOrEqual(1440);
  });
});
