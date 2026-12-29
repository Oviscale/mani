import { expect, test, type Page } from "@playwright/test";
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
  type Defect,
  type ImageObservation,
  type LinkObservation,
  type TextObservation,
} from "../support/visual-checks";

/**
 * The visual QA sweep: browser faults, broken and badly placed images, and
 * navigation that does not resolve, on every public route at three widths.
 *
 * What this catches that the existing suites do not. axe-core reports zero WCAG
 * A/AA violations across this site and still says nothing about an image painted
 * at 2.25x its source, a decoded image collapsed to zero height, a nav link that
 * 404s, or a page with two h1 elements. Those are the defects a person sees
 * first, and every one of them was live in production at some point this month.
 *
 * The judgements live in tests/support/visual-checks.ts and each has a control
 * row proving it objects to a known-bad input. This file only collects. That
 * split exists because a browser check whose selector stops matching reports
 * clean, so this file asserts it collected something before it judges it.
 */

const ROUTES = [
  "/",
  "/explore",
  "/contribute",
  "/search?q=Manchester",
  "/node/manchester",
  "/node/photograph-no-1012",
  "/node/1981-moss-side-riot",
  "/profile",
  "/login",
] as const;

const WIDTHS = [390, 768, 1440] as const;

/**
 * Console noise this archive cannot suppress. Kept deliberately short and in
 * the open: every entry here is a check that no longer runs. A CSP refusal, a
 * failed chunk or a React error must never be added.
 */
const IGNORED_CONSOLE = [
  // next/image emits this for a remote host it was told to allow; it is a build
  // configuration note, not a page fault.
  "Image with src",
] as const;

/** One status per unique href for the whole file, so a shared nav is fetched once. */
const linkStatus = new Map<string, number>();

async function collectLinkStatuses(page: Page): Promise<LinkObservation[]> {
  const hrefs: string[] = await page.evaluate(() =>
    Array.from(new Set(
      Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"))
        .map((a) => a.getAttribute("href") ?? "")
        .filter((h) => h.startsWith("/") && !h.startsWith("//")),
    )),
  );
  for (const href of hrefs) {
    if (linkStatus.has(href)) continue;
    const response = await page.request.get(href, { maxRedirects: 0, failOnStatusCode: false }).catch(() => null);
    linkStatus.set(href, response ? response.status() : 0);
  }
  return hrefs.map((href) => ({ href, status: linkStatus.get(href) ?? 0 }));
}

async function collectImages(page: Page): Promise<ImageObservation[]> {
  return page.evaluate(() => {
    const describe = (el: Element): string => {
      const parts: string[] = [];
      let node: Element | null = el;
      for (let depth = 0; node && depth < 3; depth += 1) {
        const id = node.id ? `#${node.id}` : "";
        const cls = node.classList.length > 0 ? `.${Array.from(node.classList).join(".")}` : "";
        parts.unshift(`${node.tagName.toLowerCase()}${id}${cls}`);
        node = node.parentElement;
      }
      return parts.join(" > ");
    };
    return Array.from(document.querySelectorAll("img")).map((i) => ({
      selector: describe(i),
      src: i.currentSrc || i.getAttribute("src") || "",
      naturalWidth: i.naturalWidth,
      naturalHeight: i.naturalHeight,
      clientWidth: i.clientWidth,
      clientHeight: i.clientHeight,
      alt: i.hasAttribute("alt") ? i.getAttribute("alt") : null,
      ariaHidden: i.getAttribute("aria-hidden") === "true" || i.closest("[aria-hidden='true']") !== null,
      complete: i.complete,
      devicePixelRatio: window.devicePixelRatio,
    }));
  });
}

async function collectTinyText(page: Page): Promise<TextObservation[]> {
  return page.evaluate(() => {
    const out: TextObservation[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
      // Only elements that render their own text; a wrapper inherits a size it
      // never shows, and reporting it buries the element that does.
      const own = Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim().length > 0);
      if (!own) continue;
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const size = Number.parseFloat(style.fontSize);
      if (!Number.isFinite(size) || size >= 12) continue;
      const tag = el.tagName.toLowerCase();
      const cls = el.classList.length > 0 ? `.${Array.from(el.classList).join(".")}` : "";
      out.push({ selector: `${tag}${cls}`, fontSizePx: size, text: (el.textContent ?? "").trim() });
    }
    return out;
  }) as Promise<TextObservation[]>;
}

async function widestOverflowingSelector(page: Page, viewportWidth: number): Promise<string> {
  return page.evaluate((width) => {
    let worst = { selector: "(none found)", right: width };
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.right > worst.right) {
        const cls = el.classList.length > 0 ? `.${Array.from(el.classList).join(".")}` : "";
        worst = { selector: `${el.tagName.toLowerCase()}${cls} (right edge ${Math.round(rect.right)}px)`, right: rect.right };
      }
    }
    return worst.selector;
  }, viewportWidth);
}

for (const route of ROUTES) {
  for (const width of WIDTHS) {
    test(`visual QA: ${route} at ${width}px`, async ({ page }, testInfo) => {
      // The viewport is set here, not by the project, so each route is swept at
      // all three widths exactly once. Without this skip the whole sweep runs
      // again under the second project at an identical, overridden viewport.
      test.skip(testInfo.project.name !== "desktop-chrome", "swept once, at three widths set in this spec");
      await page.setViewportSize({ width, height: 900 });

      const consoleMessages: string[] = [];
      const failedRequests: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleMessages.push(msg.text());
      });
      page.on("pageerror", (err) => consoleMessages.push(`pageerror: ${err.message}`));
      page.on("requestfailed", (req) => {
        // Playwright reports an aborted navigation prefetch as a failure; only
        // a resource the page asked for and did not get matters here.
        const failure = req.failure()?.errorText ?? "unknown";
        if (!/ERR_ABORTED/.test(failure)) failedRequests.push(`${req.url()} (${failure})`);
      });

      const response = await page.goto(route);
      expect(response, `${route} returned no response`).not.toBeNull();
      expect(response!.status(), `${route} status`).toBe(200);
      await page.waitForLoadState("networkidle");

      const images = await collectImages(page);
      const links = await collectLinkStatuses(page);
      const h1Texts = await page.locator("h1").allTextContents();
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      const text = await collectTinyText(page);

      // A sweep that collected nothing reports clean. Every route in this list
      // has navigation, so an empty link set means the collector broke, not that
      // the page is sound.
      expect(links.length, `collected no links on ${route}: the collector is broken, not the page`).toBeGreaterThan(0);

      // Only walked when the document actually overflows: the walk reads a layout
      // box for every element in the body, which is the most expensive thing in
      // this sweep and tells us nothing on a page that fits.
      const widest = scrollWidth - width > 2 ? await widestOverflowingSelector(page, width) : "";

      const defects: Defect[] = [
        ...consoleDefects([...consoleMessages, ...failedRequests.map((f) => `failed request: ${f}`)], IGNORED_CONSOLE),
        ...brokenImages(images),
        ...missingAltText(images),
        ...upscaledImages(images),
        ...invisibleImages(images),
        ...deadLinks(links),
        ...headingDefect(route, h1Texts),
        ...tinyText(text),
        ...overflowDefect(scrollWidth, width, widest, 2),
      ];

      const report = formatDefects(route, width, defects);
      expect(report, report).toBe("");
    });
  }
}

test("every primary navigation link resolves", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chrome", "host-level check, swept once");
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  await expect(nav).toBeVisible();
  const hrefs = await nav.locator("a[href]").evaluateAll((els) => els.map((e) => e.getAttribute("href") ?? ""));
  expect(hrefs.length, "primary navigation rendered no links").toBeGreaterThan(2);
  const observed: LinkObservation[] = [];
  for (const href of hrefs) {
    const response = await page.request.get(href, { maxRedirects: 0, failOnStatusCode: false });
    observed.push({ href, status: response.status() });
  }
  expect(formatDefects("primary navigation", 1440, deadLinks(observed))).toBe("");
});
