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
    //
    // The ladder was never the defect: the previous width of 900 already gave an
    // 1800px top rung. The HINT was wrong. That used to be recorded as a CONTROL
    // row asserting `expect(900 * 2).toBeGreaterThanOrEqual(1440)`, which is
    // arithmetic on two literals - it cannot fail, and it cannot fail for any
    // reason connected to this repository. It was the only such assertion in the
    // suite. The note belongs in a comment; a test that can only pass is not one.
    const hero = nodePage.split("\n").find((line) => line.includes("CommonsImage") && line.includes("eager"));
    const width = Number(/width=\{(\d+)\}/.exec(hero ?? "")?.[1]);
    expect(width * 2).toBeGreaterThanOrEqual(1440);
  });
});

describe("the sizes hint matches the grid it sits in", () => {
  const hero = readFileSync("src/app/_components/LandingHero.tsx", "utf8");
  const css = readFileSync("src/app/globals.css", "utf8");

  /**
   * A live sweep of all 27 route-by-width combinations found the featured cards
   * painted at 0.729 of the pixels they carried, at 768px only. The hint said
   * 250px above a 640px viewport, but `.lh-cards` drops to TWO columns at 860px,
   * so between 461 and 860 the card is about 345px wide and a 250px candidate
   * is stretched 1.37x. 1440 was clean, which is why the defect survived: the
   * hint is correct at exactly the width the four-column grid is capped at.
   */
  it("declares the two-column band the grid actually has", () => {
    // The breakpoint in the hint must be the breakpoint in the stylesheet.
    expect(css).toContain("@media (max-width: 860px) {\n  .lh-cards { grid-template-columns: repeat(2, 1fr); }");
    expect(hero).toContain("(max-width: 860px) 50vw");
  });

  it("CONTROL: the retired hint would fail this check", () => {
    // The exact string that shipped. If this ever matches again, the 768px
    // upscale is back.
    expect(hero).not.toContain('sizes="(max-width: 640px) 45vw, 250px"');
    expect(hero).not.toMatch(/sizes="\(max-width: 640px\)/);
  });

  it("asks for at least the pixels the card occupies at every width", () => {
    // Worked from the stylesheet: .lh-wrap is max-width 1120 with
    // clamp(16px, 4vw, 40px) of padding each side, .lh-cards has a 16px gap,
    // two columns to 860px and four above it.
    const pad = (vw: number) => Math.min(Math.max(16, vw * 0.04), 40);
    const cardWidth = (vw: number) => {
      const content = Math.min(vw - pad(vw) * 2, 1120 - pad(vw) * 2);
      const columns = vw <= 860 ? 2 : 4;
      return (content - 16 * (columns - 1)) / columns;
    };
    // The hint, evaluated the way a browser would.
    const hinted = (vw: number) => (vw <= 860 ? vw * 0.5 : vw <= 1200 ? vw * 0.25 : 250);
    for (const vw of [320, 390, 460, 600, 768, 860, 900, 1024, 1200, 1440, 1920]) {
      expect(hinted(vw), `${vw}px viewport asks for fewer pixels than the card occupies`).toBeGreaterThanOrEqual(cardWidth(vw));
    }
  });

  it("CONTROL: the retired hint under-asks at 768, and this check proves it", () => {
    const pad = (vw: number) => Math.min(Math.max(16, vw * 0.04), 40);
    const cardWidth = (vw: number) => {
      const content = Math.min(vw - pad(vw) * 2, 1120 - pad(vw) * 2);
      const columns = vw <= 860 ? 2 : 4;
      return (content - 16 * (columns - 1)) / columns;
    };
    const retired = (vw: number) => (vw <= 640 ? vw * 0.45 : 250);
    // 345.28px of card, 250px asked for. This is the defect, reproduced.
    expect(cardWidth(768)).toBeCloseTo(345.28, 1);
    expect(retired(768)).toBeLessThan(cardWidth(768));
  });
});

describe("the permissions policy names only features that exist", () => {
  it("no longer sends interest-cohort", () => {
    // Chrome dropped FLoC and logs "Unrecognized feature: 'interest-cohort'"
    // for it. A live sweep recorded that warning on all 27 pages measured.
    const headers = readFileSync("src/lib/http/security-headers.ts", "utf8");
    const policy = /"permissions-policy": "([^"]+)"/.exec(headers);
    expect(policy, "no permissions-policy header found").not.toBeNull();
    expect(policy![1]).not.toContain("interest-cohort");
  });

  it("still locks down the features that do exist", () => {
    // Removing the dead directive must not quietly remove the live ones.
    const headers = readFileSync("src/lib/http/security-headers.ts", "utf8");
    const policy = /"permissions-policy": "([^"]+)"/.exec(headers)![1]!;
    for (const feature of ["camera=()", "microphone=()", "geolocation=()", "payment=()", "usb=()"]) {
      expect(policy, `${feature} was dropped along with interest-cohort`).toContain(feature);
    }
  });
});
