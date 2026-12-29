/**
 * The judgements behind the visual QA sweep, as pure functions.
 *
 * The browser collects observations; these functions decide which of them are
 * defects. They are separated from the Playwright spec for one reason: a check
 * that runs inside a browser session can only be proven by a browser session,
 * and a browser check that silently measures nothing reports clean. Every
 * function here has a control row in tests/unit/visual-checks.test.ts that feeds
 * it a known-bad input and requires it to object — so a check cannot pass by
 * looking at an empty collection.
 *
 * Nothing here touches the DOM, so none of it can be defeated by a selector that
 * stopped matching. The spec asserts separately that it collected something.
 */

export type ImageObservation = {
  /** Where the element is, for a message a person can act on. */
  readonly selector: string;
  /** `currentSrc` where set, otherwise `src`. Empty when the element has neither. */
  readonly src: string;
  readonly naturalWidth: number;
  readonly naturalHeight: number;
  /** Layout box, CSS pixels. */
  readonly clientWidth: number;
  readonly clientHeight: number;
  /** `null` when the attribute is absent; `""` when present and empty. */
  readonly alt: string | null;
  readonly ariaHidden: boolean;
  readonly complete: boolean;
  /** `window.devicePixelRatio` at the time of measurement. */
  readonly devicePixelRatio: number;
  /**
   * Whether the element has a srcset using `w` descriptors.
   *
   * This changes what naturalWidth MEANS, which is why it is recorded. When a
   * candidate is chosen from a w-descriptor srcset the browser sets a current
   * pixel density on the image, and naturalWidth returns the intrinsic size
   * DIVIDED by that density: a 500x375 file chosen for a 195px slot reports
   * naturalWidth 195, not 500. The density correction has already accounted for
   * the screen, so multiplying by devicePixelRatio again double-counts it.
   */
  readonly hasWidthDescriptorSrcset: boolean;
};

export type LinkObservation = {
  readonly href: string;
  /** HTTP status, or 0 when the request itself failed. */
  readonly status: number;
};

export type TextObservation = {
  readonly selector: string;
  readonly fontSizePx: number;
  readonly text: string;
};

export type Defect = { readonly kind: string; readonly where: string; readonly detail: string };

/**
 * A decoded image of zero width is a broken one: the browser finished the
 * request and got nothing it could paint. `complete` alone is not enough —
 * it is also true before a `src` is ever set.
 */
export function brokenImages(images: readonly ImageObservation[]): Defect[] {
  return images
    .filter((i) => i.complete && i.naturalWidth === 0)
    .map((i) => ({ kind: "broken-image", where: i.selector, detail: `decoded 0x0 from ${i.src || "(no src)"}` }));
}

/**
 * Text alternative. An absent `alt` and an empty `alt` are different things: the
 * empty one is a deliberate claim that the image is decorative, so it is only a
 * defect when the element is absent. `aria-hidden` removes the element from the
 * accessibility tree, which is the other legitimate way to say "decorative".
 */
export function missingAltText(images: readonly ImageObservation[]): Defect[] {
  return images
    .filter((i) => !i.ariaHidden && i.alt === null)
    .map((i) => ({ kind: "missing-alt", where: i.selector, detail: `no alt attribute on ${i.src || "(no src)"}` }));
}

/**
 * An image painted larger than the pixels it carries.
 *
 * An earlier version of this said the comparison is always against DEVICE
 * pixels. That was wrong for any image with a w-descriptor srcset, which is
 * most of them here, and a live sweep at dpr 2 reported seven correctly sized
 * landing cards as "195px source in a 169px slot" - the file served was
 * 500x375, measured by fetching it and reading the JPEG header. Every one of
 * those was a false positive from double-counting the screen. The rule now
 * depends on hasWidthDescriptorSrcset, documented on that field.
 *
 * `minRatio` is the fraction of the needed pixels that must be present. 0.8
 * allows a 20% stretch, which is below the threshold where softness is visible,
 * and tolerates a candidate one step down a `srcset` ladder.
 *
 * Images that have not decoded, or that are not laid out, are not judged here —
 * brokenImages and invisibleImages own those, and double-reporting one element
 * under three headings makes a report harder to act on, not more thorough.
 */
export function upscaledImages(images: readonly ImageObservation[], minRatio = 0.8): Defect[] {
  const out: Defect[] = [];
  for (const i of images) {
    if (i.naturalWidth <= 0 || i.clientWidth <= 0) continue;
    // With a w-descriptor srcset, naturalWidth is already in CSS pixels at the
    // chosen density, so it is compared to clientWidth directly. Without one it
    // is the raw intrinsic size and the screen has not been accounted for.
    const density = i.hasWidthDescriptorSrcset ? 1 : i.devicePixelRatio;
    const needed = i.clientWidth * density;
    const ratio = i.naturalWidth / needed;
    if (ratio < minRatio) {
      const basis = i.hasWidthDescriptorSrcset
        ? "naturalWidth is density-corrected by the w-descriptor srcset, so this compares CSS pixels with CSS pixels"
        : `no w-descriptor srcset, so a ${i.devicePixelRatio}x screen needs that multiple of the CSS width`;
      out.push({
        kind: "upscaled-image",
        where: i.selector,
        detail: `${i.naturalWidth}px source in a ${i.clientWidth}px slot at dpr ${i.devicePixelRatio} (${ratio.toFixed(2)}x of the ${Math.round(needed)}px needed; ${basis}): ${i.src}`,
      });
    }
  }
  return out;
}

/**
 * An image that decoded but occupies no space. Usually a layout fault rather
 * than a media fault: a flex child that collapsed, or a figure whose container
 * has no height. It renders as a blank where a picture should be, which is the
 * "poorly placed image" case that no accessibility scanner reports.
 */
export function invisibleImages(images: readonly ImageObservation[]): Defect[] {
  return images
    .filter((i) => i.complete && i.naturalWidth > 0 && (i.clientWidth === 0 || i.clientHeight === 0))
    .map((i) => ({
      kind: "invisible-image",
      where: i.selector,
      detail: `decoded ${i.naturalWidth}x${i.naturalHeight} but laid out ${i.clientWidth}x${i.clientHeight}: ${i.src}`,
    }));
}

/**
 * Horizontal overflow. `tolerance` absorbs sub-pixel layout rounding, which can
 * put scrollWidth one pixel over the viewport on a page that does not scroll.
 * Two pixels is small enough that a real overflowing element still trips it:
 * the smallest real cases observed are a fixed-width table or a long unbroken
 * URL, both tens of pixels over.
 */
export function overflowDefect(scrollWidth: number, viewportWidth: number, widestSelector: string, tolerance = 2): Defect[] {
  const excess = scrollWidth - viewportWidth;
  if (excess <= tolerance) return [];
  return [{ kind: "horizontal-overflow", where: widestSelector, detail: `document is ${excess}px wider than the ${viewportWidth}px viewport` }];
}

/** A link in the page that does not resolve. 0 means the request failed outright. */
export function deadLinks(links: readonly LinkObservation[]): Defect[] {
  return links
    .filter((l) => l.status === 0 || l.status >= 400)
    .map((l) => ({ kind: "dead-link", where: l.href, detail: l.status === 0 ? "request failed" : `HTTP ${l.status}` }));
}

/**
 * Exactly one `h1` per document. Zero leaves assistive technology and crawlers
 * with no name for the page; more than one makes the outline ambiguous. Both are
 * navigation defects, which is why they are reported as one kind.
 */
export function headingDefect(route: string, h1Texts: readonly string[]): Defect[] {
  if (h1Texts.length === 1) return [];
  return [{ kind: "h1-count", where: route, detail: `${h1Texts.length} h1 elements: ${JSON.stringify(h1Texts)}` }];
}

/**
 * Text below the readable floor. WCAG 2.2 has no absolute minimum, but 1.4.4
 * requires 200% zoom without loss of content, and below 12px this archive's body
 * face loses stroke contrast before that point. Rendered `font-size` is read
 * from the browser, so a rem value that resolves differently is still caught.
 */
export function tinyText(entries: readonly TextObservation[], floorPx = 12): Defect[] {
  return entries
    .filter((e) => e.fontSizePx > 0 && e.fontSizePx < floorPx)
    .map((e) => ({ kind: "tiny-text", where: e.selector, detail: `${e.fontSizePx}px is below the ${floorPx}px floor: ${JSON.stringify(e.text.slice(0, 60))}` }));
}

/**
 * Console output that means something is wrong. Messages are matched against an
 * ignore list of substrings, because a third-party embed can log noise a page
 * cannot suppress. The list is passed in rather than kept here so a spec cannot
 * quietly grow it: every entry is visible at the call site.
 */
/**
 * A GPU driver performance diagnostic emitted by the renderer process, not by
 * the page.
 *
 * Found by measurement on the GitHub runner: four of 41 cases failed, all on
 * /explore, all carrying
 *   warning: [.WebGL-0x...]GL Driver Message (OpenGL, Performance, ...): GPU stall...
 * /explore is the only WebGL route, the runner renders WebGL in software, and
 * the same sweep against the same deployment from real Chrome reports none of
 * these. The anchor is the bracketed renderer-process tag immediately followed
 * by "GL Driver Message (", plus the Performance severity class — page script
 * calling console.warn cannot produce that prefix, and a driver message of any
 * other class is still reported.
 */
export function isRendererDriverNoise(message: string): boolean {
  return /^warning: \[\.[A-Za-z]+-0x[0-9a-f]+\]GL Driver Message \([^)]*\bPerformance\b[^)]*\):/.test(message);
}

export function consoleDefects(messages: readonly string[], ignore: readonly string[] = []): Defect[] {
  return messages
    .filter((m) => !isRendererDriverNoise(m))
    .filter((m) => !ignore.some((i) => m.includes(i)))
    .map((m) => ({ kind: "console-error", where: "console", detail: m }));
}

export type ControlObservation = {
  /** The accessible name or visible text, trimmed, for a message a person can act on. */
  readonly label: string;
  readonly selector: string;
  /**
   * The element the centre of this control hit-tests to, when that element is
   * not the control and does not contain it; `null` when the control itself is
   * on top. Recorded as TAG.className so a message names the thing in the way.
   */
  readonly coveredBy: string | null;
  /**
   * Whether the control was scrolled to the middle of the viewport before the
   * hit test.
   *
   * This is the whole difference between a defect and noise. An element under
   * the fixed footer at the current scroll offset is usually reachable one
   * scroll later; an element under the fixed header is not reachable at any
   * offset, because scrolling moves it further up and further under. Only a
   * reading taken after scrolling distinguishes the two.
   */
  readonly scrolledIntoView: boolean;
};

/**
 * A control the page covers wherever the page is scrolled to.
 *
 * Not a style complaint: a covered control cannot be clicked at all, so a route
 * whose only way back is covered has no way back. Found by measurement after the
 * per-route <main> elements were collapsed into one layout landmark, which left
 * two wrappers with no offset below the 56px fixed header.
 */
export function unreachableControls(controls: readonly ControlObservation[]): Defect[] {
  return controls
    .filter((c) => c.scrolledIntoView && c.coveredBy !== null)
    .map((c) => ({
      kind: "unreachable-control" as const,
      where: c.selector,
      detail: `"${c.label}" is covered by ${c.coveredBy} after being scrolled into view, so it cannot be clicked at any scroll position`,
    }));
}

/** One readable block, so a failure names every defect rather than the first. */
export function formatDefects(route: string, viewport: number, defects: readonly Defect[]): string {
  if (defects.length === 0) return "";
  const lines = defects.map((d) => `  [${d.kind}] ${d.where}\n      ${d.detail}`);
  return `${defects.length} visual defect(s) on ${route} at ${viewport}px:\n${lines.join("\n")}`;
}

/**
 * A resource the page fetched more than once.
 *
 * Found by measurement, not by review: the single font file Next preloaded was
 * requested twice on every page of the deployed preview, because the preload
 * link never matched the @font-face request. The response was cacheable and
 * CORS-clean, document.fonts confirmed the face was applied, and nothing failed
 * — so no existing check could see it. A duplicate download of the primary font
 * on every page view is a real cost that reports as success.
 *
 * `allowance` exists because a legitimate page can request one URL twice: a
 * navigation that is retried, or an image used in two places before the cache
 * warms. Two identical font or script fetches is not that.
 */
export function duplicateRequests(urls: readonly string[], allowance = 1): Defect[] {
  const counts = new Map<string, number>();
  for (const url of urls) counts.set(url, (counts.get(url) ?? 0) + 1);
  return Array.from(counts.entries())
    .filter(([, count]) => count > allowance)
    .map(([url, count]) => ({
      kind: "duplicate-request",
      where: url,
      detail: `requested ${count} times; a preload that does not match its eventual request downloads the file twice`,
    }));
}
