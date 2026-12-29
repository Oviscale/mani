import { describe, expect, it } from "vitest";
import {
  brokenImages,
  consoleDefects,
  deadLinks,
  formatDefects,
  headingDefect,
  invisibleImages,
  missingAltText,
  overflowDefect,
  tinyText,
  upscaledImages,
  type ImageObservation,
} from "../support/visual-checks";

/**
 * Control rows for the visual QA sweep.
 *
 * The sweep itself runs in a browser, where a selector that stops matching makes
 * every check pass. These tests feed the same judgements a known-bad observation
 * and require each one to object, and a known-good one and require silence. The
 * thresholds are written as literals, never imported from the module under test:
 * a test that reads the constant it pins moves with the mutant and cannot fail
 * when that constant changes.
 */

const SOUND: ImageObservation = {
  selector: "figure img",
  src: "https://upload.wikimedia.org/thumb/960px-x.jpg",
  naturalWidth: 960,
  naturalHeight: 640,
  clientWidth: 480,
  clientHeight: 320,
  alt: "A photograph of the Kath Locke Centre",
  ariaHidden: false,
  complete: true,
  devicePixelRatio: 2,
};

const img = (over: Partial<ImageObservation>): ImageObservation => ({ ...SOUND, ...over });

describe("brokenImages", () => {
  it("passes an image that decoded", () => {
    expect(brokenImages([SOUND])).toEqual([]);
  });

  it("CONTROL: flags a request that completed with nothing to paint", () => {
    const defects = brokenImages([img({ naturalWidth: 0, naturalHeight: 0, src: "https://example.test/gone.jpg" })]);
    expect(defects).toHaveLength(1);
    expect(defects[0]!.kind).toBe("broken-image");
    expect(defects[0]!.detail).toContain("gone.jpg");
  });

  it("does not flag an image that has not finished loading", () => {
    // complete=false with naturalWidth 0 is a load in flight, not a failure.
    expect(brokenImages([img({ complete: false, naturalWidth: 0 })])).toEqual([]);
  });
});

describe("missingAltText", () => {
  it("passes a described image", () => {
    expect(missingAltText([SOUND])).toEqual([]);
  });

  it("CONTROL: flags an image with no alt attribute at all", () => {
    const defects = missingAltText([img({ alt: null })]);
    expect(defects).toHaveLength(1);
    expect(defects[0]!.kind).toBe("missing-alt");
  });

  it("accepts an explicitly decorative image", () => {
    // alt="" is a claim, not an omission. Flagging it would push authors to
    // invent descriptions for spacers, which is worse for a screen reader.
    expect(missingAltText([img({ alt: "" })])).toEqual([]);
    expect(missingAltText([img({ alt: null, ariaHidden: true })])).toEqual([]);
  });
});

describe("upscaledImages", () => {
  it("passes a source that covers its slot at this pixel ratio", () => {
    expect(upscaledImages([SOUND])).toEqual([]);
  });

  it("CONTROL: flags the 640px-source-in-a-1440px-slot case", () => {
    // The real defect this was written for: the node hero told the browser
    // sizes="640px" while .nd-hero img is width:100% of a full-bleed figure.
    const defects = upscaledImages([img({ naturalWidth: 640, clientWidth: 1440, devicePixelRatio: 1 })]);
    expect(defects).toHaveLength(1);
    expect(defects[0]!.kind).toBe("upscaled-image");
    expect(defects[0]!.detail).toContain("0.44x");
  });

  it("CONTROL: counts device pixels, not CSS pixels", () => {
    // A 640px source in a 640px slot is sound at dpr 1 and upscaled at dpr 2.
    // If the ratio ignored devicePixelRatio both of these would read clean.
    expect(upscaledImages([img({ naturalWidth: 640, clientWidth: 640, devicePixelRatio: 1 })])).toEqual([]);
    expect(upscaledImages([img({ naturalWidth: 640, clientWidth: 640, devicePixelRatio: 2 })])).toHaveLength(1);
  });

  it("tolerates a stretch under the threshold but not over it", () => {
    // 0.8 is the allowance. 0.85 passes, 0.75 does not.
    expect(upscaledImages([img({ naturalWidth: 850, clientWidth: 1000, devicePixelRatio: 1 })])).toEqual([]);
    expect(upscaledImages([img({ naturalWidth: 750, clientWidth: 1000, devicePixelRatio: 1 })])).toHaveLength(1);
  });

  it("leaves undecoded and unlaid-out images to the other checks", () => {
    expect(upscaledImages([img({ naturalWidth: 0, clientWidth: 1440 })])).toEqual([]);
    expect(upscaledImages([img({ clientWidth: 0 })])).toEqual([]);
  });
});

describe("invisibleImages", () => {
  it("passes an image with a layout box", () => {
    expect(invisibleImages([SOUND])).toEqual([]);
  });

  it("CONTROL: flags a decoded image collapsed to zero height", () => {
    const defects = invisibleImages([img({ clientHeight: 0 })]);
    expect(defects).toHaveLength(1);
    expect(defects[0]!.kind).toBe("invisible-image");
    expect(defects[0]!.detail).toContain("960x640");
  });

  it("does not double-report a broken image as invisible", () => {
    expect(invisibleImages([img({ naturalWidth: 0, naturalHeight: 0, clientWidth: 0, clientHeight: 0 })])).toEqual([]);
  });
});

describe("overflowDefect", () => {
  it("passes a document that fits", () => {
    expect(overflowDefect(390, 390, "body")).toEqual([]);
  });

  it("CONTROL: flags a document wider than the viewport", () => {
    const defects = overflowDefect(612, 390, "table.wide");
    expect(defects).toHaveLength(1);
    expect(defects[0]!.kind).toBe("horizontal-overflow");
    expect(defects[0]!.detail).toContain("222px");
  });

  it("absorbs sub-pixel rounding but not a real overflow", () => {
    // 2px is the allowance, so 2 over passes and 3 over does not.
    expect(overflowDefect(392, 390, "body")).toEqual([]);
    expect(overflowDefect(393, 390, "body")).toHaveLength(1);
  });
});

describe("deadLinks", () => {
  it("passes links that resolve", () => {
    expect(deadLinks([{ href: "/explore", status: 200 }, { href: "/node/manchester", status: 200 }])).toEqual([]);
  });

  it("CONTROL: flags the /explore 404 this branch was opened for", () => {
    const defects = deadLinks([{ href: "/explore", status: 404 }]);
    expect(defects).toHaveLength(1);
    expect(defects[0]!.kind).toBe("dead-link");
    expect(defects[0]!.detail).toBe("HTTP 404");
  });

  it("CONTROL: flags a request that never completed", () => {
    expect(deadLinks([{ href: "/contribute", status: 0 }])[0]!.detail).toBe("request failed");
  });

  it("does not flag a redirect", () => {
    expect(deadLinks([{ href: "/search", status: 307 }])).toEqual([]);
  });
});

describe("headingDefect", () => {
  it("passes exactly one h1", () => {
    expect(headingDefect("/", ["Everything that makes Manchester, Manchester"])).toEqual([]);
  });

  it("CONTROL: flags a page with no h1", () => {
    expect(headingDefect("/explore", [])[0]!.detail).toContain("0 h1 elements");
  });

  it("CONTROL: flags a page with two h1 elements", () => {
    // The real risk here: /explore carries a screen-reader h1 and the graph
    // region renders its own heading, so a change to either can produce two.
    const defects = headingDefect("/explore", ["Explore the Manchester knowledge graph", "Manchester, as one knowledge graph"]);
    expect(defects).toHaveLength(1);
    expect(defects[0]!.detail).toContain("2 h1 elements");
  });
});

describe("tinyText", () => {
  it("passes text at the floor", () => {
    expect(tinyText([{ selector: ".nd-cite", fontSizePx: 12, text: "a citation" }])).toEqual([]);
  });

  it("CONTROL: flags 0.74rem, the size this archive actually shipped", () => {
    // 0.74rem resolved to 11.84px and was in use 254 times on /node/manchester.
    const defects = tinyText([{ selector: ".nd-meta", fontSizePx: 11.84, text: "Evidence and provenance" }]);
    expect(defects).toHaveLength(1);
    expect(defects[0]!.kind).toBe("tiny-text");
    expect(defects[0]!.detail).toContain("11.84px");
  });

  it("ignores an element with no resolved size", () => {
    expect(tinyText([{ selector: "template", fontSizePx: 0, text: "" }])).toEqual([]);
  });
});

describe("consoleDefects", () => {
  it("passes a silent console", () => {
    expect(consoleDefects([])).toEqual([]);
  });

  it("CONTROL: flags a CSP refusal", () => {
    const msg = "Refused to execute inline script because it violates the following Content Security Policy directive";
    const defects = consoleDefects([msg]);
    expect(defects).toHaveLength(1);
    expect(defects[0]!.detail).toBe(msg);
  });

  it("honours an explicit ignore list without swallowing everything", () => {
    expect(consoleDefects(["third-party embed noise"], ["third-party embed"])).toEqual([]);
    expect(consoleDefects(["Refused to load the script"], ["third-party embed"])).toHaveLength(1);
  });
});

describe("formatDefects", () => {
  it("is empty when there is nothing to report", () => {
    expect(formatDefects("/", 390, [])).toBe("");
  });

  it("CONTROL: names every defect, not just the first", () => {
    // A failure message that truncates is how a second defect goes unfixed for
    // a whole cycle: the run stops at the first assertion either way.
    const report = formatDefects("/node/manchester", 1440, [
      { kind: "broken-image", where: "figure img", detail: "decoded 0x0" },
      { kind: "dead-link", where: "/explore", detail: "HTTP 404" },
    ]);
    expect(report).toContain("2 visual defect(s) on /node/manchester at 1440px");
    expect(report).toContain("broken-image");
    expect(report).toContain("dead-link");
    expect(report).toContain("HTTP 404");
  });
});
