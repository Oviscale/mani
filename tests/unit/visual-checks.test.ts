import { describe, expect, it } from "vitest";
import {
  brokenImages,
  consoleDefects,
  deadLinks,
  duplicateRequests,
  formatDefects,
  headingDefect,
  invisibleImages,
  missingAltText,
  overflowDefect,
  tinyText,
  upscaledImages,
  type Defect,
  type ImageObservation,
  unreachableControls,
  type ControlObservation,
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
  // No w-descriptor srcset by default, so naturalWidth is the raw intrinsic
  // size and the screen multiplies what the slot needs. The srcset case is
  // covered by its own rows below.
  hasWidthDescriptorSrcset: false,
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

/**
 * Rows added after an adversarial mutation run. The first 32 cases left 24
 * non-equivalent rule mutations alive — a 500 link, a zero-WIDTH image, a 1.5x
 * or 3x screen, text under 10px, a third h1, a truncated report and an empty
 * `where` all passed. Each row below was written against a named survivor, and
 * each pins a boundary with a literal rather than reading the constant it tests.
 */
describe("mutants that survived the first 32 rows", () => {
  it("deadLinks flags a 500, a 403 and a 410, not only a 404", () => {
    // Survivor: `>= 400` narrowed to `=== 404`, `>= 404` or `>= 308`.
    for (const status of [400, 403, 404, 410, 418, 500, 502, 503]) {
      expect(deadLinks([{ href: "/x", status }]), `HTTP ${status} read clean`).toHaveLength(1);
    }
    // And the boundary holds from below: 399 is not a failure.
    for (const status of [200, 204, 301, 302, 307, 308, 399]) {
      expect(deadLinks([{ href: "/x", status }]), `HTTP ${status} was called dead`).toEqual([]);
    }
  });

  it("invisibleImages flags zero WIDTH as well as zero height", () => {
    // Survivor: the `clientWidth === 0` arm deleted. Only zero height was tested.
    expect(invisibleImages([img({ clientWidth: 0, clientHeight: 320 })])).toHaveLength(1);
    expect(invisibleImages([img({ clientWidth: 480, clientHeight: 0 })])).toHaveLength(1);
    expect(invisibleImages([img({ clientWidth: 0, clientHeight: 0 })])).toHaveLength(1);
  });

  it("invisibleImages ignores an image still loading", () => {
    // Survivor: `i.complete &&` deleted. An image mid-flight has no layout box
    // yet and is not a defect.
    expect(invisibleImages([img({ complete: false, clientHeight: 0 })])).toEqual([]);
  });

  it("upscaledImages uses the real pixel ratio, not a clamped one", () => {
    // Survivor: devicePixelRatio replaced by Math.min(dpr, 2) or a 1-or-2 step.
    // A 1000px source in a 600px slot is sound at 1.5x and short at 3x.
    expect(upscaledImages([img({ naturalWidth: 1000, clientWidth: 600, devicePixelRatio: 1.5 })])).toEqual([]);
    const at3x = upscaledImages([img({ naturalWidth: 1000, clientWidth: 600, devicePixelRatio: 3 })]);
    expect(at3x).toHaveLength(1);
    expect(at3x[0]!.detail).toContain("dpr 3");
    // A clamp to 2 would have called the 3x case 0.83 and passed it.
    expect(at3x[0]!.detail).toContain("0.56x");
  });

  it("upscaledImages puts the threshold at exactly 0.8", () => {
    // Survivors: minRatio moved to 0.76 or 0.84, and `<` relaxed to `<=`.
    const atRatio = (ratio: number) => upscaledImages([img({ naturalWidth: Math.round(1000 * ratio), clientWidth: 1000, devicePixelRatio: 1 })]);
    expect(atRatio(0.8), "exactly 0.8 must pass").toEqual([]);
    expect(atRatio(0.799), "0.799 must fail").toHaveLength(1);
    expect(atRatio(0.76), "0.76 must fail").toHaveLength(1);
    expect(atRatio(0.84), "0.84 must pass").toEqual([]);
  });

  it("tinyText flags text well under the floor and passes it at exactly 12", () => {
    // Survivors: floor moved to 11.9, and the `> 0` guard widened to `>= 10`,
    // which made everything under 10px invisible to the check.
    for (const size of [1, 8, 9, 9.9, 10, 11, 11.5, 11.9, 11.99]) {
      expect(tinyText([{ selector: "p", fontSizePx: size, text: "x" }]), `${size}px read clean`).toHaveLength(1);
    }
    for (const size of [12, 12.01, 14, 16]) {
      expect(tinyText([{ selector: "p", fontSizePx: size, text: "x" }]), `${size}px was called tiny`).toEqual([]);
    }
  });

  it("consoleDefects matches an ignore entry anywhere in the message, as one phrase", () => {
    // Survivors: `includes` narrowed to `startsWith`, or widened to "any word
    // of the entry", which would make an entry containing "src" swallow a
    // script-src CSP refusal.
    expect(consoleDefects(["prefix then the phrase then suffix"], ["the phrase"])).toEqual([]);
    // Not word-split: an entry of two words must not match a message carrying
    // only one of them.
    expect(consoleDefects(["Refused to load the script because of script-src"], ["Image with src"])).toHaveLength(1);
    expect(consoleDefects(["Image with something else"], ["Image with src"])).toHaveLength(1);
  });

  it("headingDefect flags three h1 elements", () => {
    // Survivor: the rule relaxed to accept 3 or more.
    expect(headingDefect("/", ["a", "b", "c"])).toHaveLength(1);
    expect(headingDefect("/", ["a", "b", "c", "d"])).toHaveLength(1);
  });

  it("formatDefects names all three defects, not the first two", () => {
    // Survivor: the report truncated to two entries. The old row fed exactly two.
    const report = formatDefects("/", 1440, [
      { kind: "broken-image", where: "a", detail: "one" },
      { kind: "dead-link", where: "b", detail: "two" },
      { kind: "tiny-text", where: "c", detail: "three" },
    ]);
    expect(report).toContain("3 visual defect(s)");
    for (const token of ["a", "b", "c", "one", "two", "three"]) {
      expect(report, `${token} missing from the report`).toContain(token);
    }
  });

  it("every defect names where it is and what is wrong", () => {
    // Survivors: `where` emitted as "" by brokenImages, deadLinks and
    // headingDefect, `detail` emptied by missingAltText, and `d.where` dropped
    // from the formatter. A defect with no location is not actionable.
    const all: Defect[] = [
      ...brokenImages([img({ naturalWidth: 0, selector: "figure img", src: "https://x.test/a.jpg" })]),
      ...missingAltText([img({ alt: null, selector: "ul li img" })]),
      ...upscaledImages([img({ naturalWidth: 100, clientWidth: 1000, devicePixelRatio: 1, selector: "div img" })]),
      ...invisibleImages([img({ clientHeight: 0, selector: "span img" })]),
      ...deadLinks([{ href: "/explore", status: 404 }]),
      ...headingDefect("/explore", []),
      ...tinyText([{ selector: "p.small", fontSizePx: 10, text: "x" }]),
      ...overflowDefect(500, 390, "table.wide"),
    ];
    expect(all).toHaveLength(8);
    for (const d of all) {
      expect(d.where, `a ${d.kind} defect has no location`).not.toBe("");
      expect(d.detail, `a ${d.kind} defect has no detail`).not.toBe("");
    }
    // And the formatter carries both through.
    const report = formatDefects("/explore", 390, all);
    for (const d of all) {
      expect(report).toContain(d.where);
      expect(report).toContain(d.detail);
    }
  });

  it("brokenImages and missingAltText do not exempt an image with no src", () => {
    // Survivor: an early return for an empty `src`. An <img> with no src that
    // the browser marked complete is the most broken an image gets.
    expect(brokenImages([img({ naturalWidth: 0, src: "" })])).toHaveLength(1);
    expect(missingAltText([img({ alt: null, src: "" })])).toHaveLength(1);
  });

  it("brokenImages does not require both dimensions to be zero", () => {
    // Survivor: `naturalHeight === 0` added to the condition. A decode can
    // report a width of 0 with a non-zero height.
    expect(brokenImages([img({ naturalWidth: 0, naturalHeight: 480 })])).toHaveLength(1);
  });
});

describe("srcset density correction", () => {
  /**
   * The false positive this exists to stop. A live sweep at dpr 2 reported
   * seven landing cards as "195px source in a 169px slot". The file actually
   * served was 500x375 — fetched and measured from its JPEG header. naturalWidth
   * read 195 because the browser had set a current pixel density of about 2.56
   * from the w-descriptor srcset and divided the intrinsic size by it. The check
   * then multiplied by devicePixelRatio as well, counting the screen twice.
   */
  it("does not double-count the screen for a w-descriptor srcset", () => {
    const card = img({
      naturalWidth: 195,
      naturalHeight: 146,
      clientWidth: 169,
      clientHeight: 127,
      devicePixelRatio: 2,
      hasWidthDescriptorSrcset: true,
      src: "https://upload.wikimedia.org/.../500px-Manchester_town_hall.jpg",
    });
    expect(upscaledImages([card]), "a correctly sized card was called upscaled").toEqual([]);
  });

  it("CONTROL: the same numbers without a srcset ARE a defect", () => {
    // Identical observation, raw intrinsic size: 195 real pixels painted across
    // 169 CSS px on a 2x screen needs 338, which is 0.58x. Both verdicts must
    // not come out the same, or the branch does nothing.
    const raw = img({
      naturalWidth: 195,
      clientWidth: 169,
      devicePixelRatio: 2,
      hasWidthDescriptorSrcset: false,
    });
    const defects = upscaledImages([raw]);
    expect(defects).toHaveLength(1);
    expect(defects[0]!.detail).toContain("0.58x");
    expect(defects[0]!.detail).toContain("no w-descriptor srcset");
  });

  it("CONTROL: still flags the real node hero, which does have a srcset", () => {
    // The defect this whole check was written for: a 640px-wide decode painted
    // across a 1440px slot at dpr 1. The density correction is 1 here, so the
    // srcset branch must still catch it — a branch that exempted every srcset
    // image would silence the original finding.
    const heroImg = img({
      naturalWidth: 640,
      naturalHeight: 480,
      clientWidth: 1440,
      clientHeight: 960,
      devicePixelRatio: 1,
      hasWidthDescriptorSrcset: true,
    });
    const defects = upscaledImages([heroImg]);
    expect(defects).toHaveLength(1);
    expect(defects[0]!.detail).toContain("0.44x");
    expect(defects[0]!.detail).toContain("density-corrected");
  });

  it("flags a srcset image whose chosen candidate is genuinely too small", () => {
    // Density correction is not an exemption. 300 CSS px of source under a
    // 500px slot is 0.6x whatever the screen is.
    expect(upscaledImages([img({ naturalWidth: 300, clientWidth: 500, devicePixelRatio: 1, hasWidthDescriptorSrcset: true })])).toHaveLength(1);
    expect(upscaledImages([img({ naturalWidth: 300, clientWidth: 500, devicePixelRatio: 3, hasWidthDescriptorSrcset: true })])).toHaveLength(1);
  });
});

describe("duplicateRequests", () => {
  it("passes a page that fetches each resource once", () => {
    expect(duplicateRequests(["/a.woff2", "/b.woff2", "/c.js"])).toEqual([]);
  });

  it("CONTROL: flags the double font fetch measured on the preview", () => {
    // 313510e2713fb214-s.p.woff2 was requested twice on every page because
    // Next's preload link never matched the @font-face request.
    const defects = duplicateRequests([
      "/_next/static/media/313510e2713fb214-s.p.woff2",
      "/_next/static/media/313510e2713fb214-s.p.woff2",
      "/_next/static/media/cdec7fa3927eb560-s.woff2",
    ]);
    expect(defects).toHaveLength(1);
    expect(defects[0]!.kind).toBe("duplicate-request");
    expect(defects[0]!.where).toContain("313510e2713fb214");
    expect(defects[0]!.detail).toContain("requested 2 times");
  });

  it("CONTROL: counts every repeat, not just the first", () => {
    const defects = duplicateRequests(["/x", "/x", "/x", "/y", "/y"]);
    expect(defects).toHaveLength(2);
    expect(defects.find((d) => d.where === "/x")!.detail).toContain("3 times");
  });

  it("honours the allowance exactly", () => {
    // allowance 1 means one fetch is fine and two is not; raising it to 2 must
    // change that answer, or the parameter does nothing.
    expect(duplicateRequests(["/x", "/x"], 1)).toHaveLength(1);
    expect(duplicateRequests(["/x", "/x"], 2)).toEqual([]);
    expect(duplicateRequests(["/x", "/x", "/x"], 2)).toHaveLength(1);
  });
});

describe("a GPU driver performance message is the runner's, not the page's", () => {
  // Four of 41 cases failed on the GitHub runner, all on /explore, all with the
  // same message. /explore is the only WebGL route (Sigma.js), and the runner
  // renders WebGL through a software GL stack that emits performance
  // diagnostics the local real-Chrome run never produces. The message carries a
  // renderer-process tag that page JavaScript cannot forge through
  // console.warn, so the rule is anchored on that tag plus the Performance
  // class — not on the words "GL Driver Message".
  const real =
    "warning: [.WebGL-0x24c400391400]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadPixels";

  it("drops the real runner message", () => {
    expect(consoleDefects([real])).toEqual([]);
  });

  it("CONTROL keeps a GL driver message that is not a Performance class", () => {
    const err = real.replace("Performance", "Error");
    expect(consoleDefects([err])).toHaveLength(1);
  });

  it("CONTROL keeps a page-authored message that merely says GL Driver Message", () => {
    expect(
      consoleDefects(["error: GL Driver Message (OpenGL, Performance): something our code logged"]),
    ).toHaveLength(1);
  });

  it("CONTROL keeps an ERROR-level driver message, tag and Performance class alike", () => {
    // Without this row the leading "warning: " anchor can be deleted and every
    // test still passes, so an error-level driver diagnostic would be dropped
    // silently. Found by mutation, not by review.
    const err = real.replace("warning: ", "error: ");
    expect(consoleDefects([err])).toHaveLength(1);
  });

  it("CONTROL keeps a warning with a renderer tag but no driver message", () => {
    expect(
      consoleDefects(["warning: [.WebGL-0x24c400391400]texture bound to an incomplete framebuffer"]),
    ).toHaveLength(1);
  });

  it("CONTROL still reports an ordinary console error", () => {
    expect(consoleDefects(["error: Uncaught TypeError: x is not a function"])).toHaveLength(1);
  });

  it("CONTROL the explicit ignore list still works alongside the rule", () => {
    expect(consoleDefects(["error: a known thing"], ["a known thing"])).toEqual([]);
  });
});

describe("a control the fixed chrome covers at every scroll position", () => {
  // Found by measurement, not review. Collapsing the per-route <main> elements
  // into one layout landmark left two wrappers with no offset below the 56px
  // fixed header: both breadcrumb links on /node/* and the back link on /login
  // and /profile were covered by it. A covered control is not merely awkward —
  // it cannot be clicked at any scroll offset, so the route has no way back.
  // No existing check could see it: the links resolve, return 200 and have
  // accessible names, so dead-link, heading and console checks all pass.
  const covered = (label: string, coveredBy: string): ControlObservation => ({
    label, selector: "a", coveredBy, scrolledIntoView: true,
  });

  it("reports a control still covered after being scrolled into view", () => {
    const d = unreachableControls([covered("Why You Love Manchester", "HEADER.oa-brand")]);
    expect(d).toHaveLength(1);
    expect(d[0]!.kind).toBe("unreachable-control");
    expect(d[0]!.detail).toContain("HEADER.oa-brand");
    expect(d[0]!.detail).toContain("Why You Love Manchester");
  });

  it("CONTROL says nothing about a control nothing covers", () => {
    expect(unreachableControls([{ label: "Explore", selector: "a", coveredBy: null, scrolledIntoView: true }]))
      .toEqual([]);
  });

  it("CONTROL does not report a control that was never scrolled into view", () => {
    // Without the scroll the reading is a scroll-position artifact: an element
    // under the fixed footer right now may sit clear of it once scrolled. Six
    // such readings on /search, /category and /explore were not defects.
    expect(unreachableControls([covered("Longsight", "FOOTER.oa-foot")].map((o) => ({ ...o, scrolledIntoView: false }))))
      .toEqual([]);
  });

  it("CONTROL reports every covered control, not only the first", () => {
    expect(unreachableControls([
      covered("Manchester Mark Two", "SPAN.oa-wm"),
      covered("Why You Love Manchester", "SPAN.oa-sub"),
    ])).toHaveLength(2);
  });

  it("CONTROL an empty collection is not a pass on its own", () => {
    // The spec asserts separately that it collected controls; this row only
    // fixes the contract that nothing is invented from nothing.
    expect(unreachableControls([])).toEqual([]);
  });
});
