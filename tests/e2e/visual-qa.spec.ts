import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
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
  type LinkObservation,
  type TextObservation,
  unreachableControls,
} from "../support/visual-checks";
import { collectControls } from "../support/collect-controls";

/**
 * The visual QA sweep: browser faults, broken and badly placed images, and
 * navigation that does not resolve, across every public route.
 *
 * What this catches that the existing suites do not. axe-core reports zero WCAG
 * A/AA violations across this site and still says nothing about an image painted
 * at 2.25x its source, a decoded image collapsed to zero height, a nav link that
 * 404s, or a route whose h1 count changes with a button press. Every one of
 * those has been live on this site, and the first run of this sweep against a
 * deployed preview failed 27 of 28 cases on real defects.
 *
 * The judgements live in tests/support/visual-checks.ts, each with control rows
 * that feed it a known-bad input and require it to object. This file only
 * collects — with one deliberate exception noted at collectText.
 *
 * An adversarial review of the first version found four ways this file could
 * pass while measuring nothing, and each is now closed:
 *
 *  - It skipped on `testInfo.project.name !== "desktop-chrome"`, so running with
 *    `--project=mobile-390`, or renaming that project, skipped all 28 cases and
 *    exited green. The sweep now builds its own contexts and depends on no
 *    project name at all.
 *  - The collector decided what counted as small text before `tinyText` saw it,
 *    so widening the collector's own filter silenced the check with every
 *    control row still passing.
 *  - Four of five collectors could return an empty set on a route with no images
 *    and read clean, and both /ual and /explore swallow a database failure, so
 *    an outage rendered an empty page that passed. Routes that must carry an
 *    image now assert they found one.
 *  - devicePixelRatio was 1 in every case, so the device-pixel branch of
 *    upscaledImages was never exercised outside a unit fixture. The sweep now
 *    includes a 2x pass.
 */

/** Route, and whether it must render at least one image for the sweep to trust itself. */
const ROUTES: readonly { path: string; mustHaveImage: boolean }[] = [
  { path: "/", mustHaveImage: true },
  { path: "/explore", mustHaveImage: false },
  { path: "/contribute", mustHaveImage: false },
  { path: "/search?q=Manchester", mustHaveImage: false },
  { path: "/node/manchester", mustHaveImage: true },
  { path: "/node/photograph-no-1012", mustHaveImage: true },
  { path: "/node/1981-moss-side-riot", mustHaveImage: false },
  { path: "/category/why-you-love-manchester", mustHaveImage: false },
  { path: "/profile", mustHaveImage: false },
  { path: "/login", mustHaveImage: false },
];

/**
 * Width and device pixel ratio together. The 2x pass is the point of the pair:
 * at dpr 2 a source that exactly fills its CSS slot carries half the pixels the
 * screen will paint, and the node hero's thumbnail ladder stops at 1920w.
 */
const VIEWPORTS: readonly { width: number; dpr: number }[] = [
  { width: 390, dpr: 2 },
  { width: 768, dpr: 1 },
  { width: 1440, dpr: 1 },
  { width: 1440, dpr: 2 },
];

/**
 * Console output this archive cannot suppress. Deliberately EMPTY.
 *
 * It previously held "Image with src", justified by a comment saying next/image
 * warns about allowed remote hosts. next/image is not imported anywhere in src —
 * the app renders a raw <img> — and every Next message with that prefix is
 * development-only, so against a production build the entry matched nothing and
 * against a dev server it would have swallowed real render crashes. As a
 * substring it also swallowed any application error containing the phrase.
 *
 * Every entry added here is a check that stops running. A CSP refusal, a failed
 * chunk or a React error must never be added.
 */
const IGNORED_CONSOLE: readonly string[] = [];

/** One status per unique URL for the whole file, so a shared shell is fetched once. */
const linkStatus = new Map<string, number>();

async function collectLinkStatuses(page: Page, baseOrigin: string): Promise<LinkObservation[]> {
  // Resolved through the DOM, so a relative href, an absolute same-origin URL
  // and a root-relative path are all normalised the same way. The first version
  // read the raw attribute and only accepted one that began with "/", so
  // "node/x", "https://mani.oviscale.com/x" and "#graph-main" were never checked.
  const hrefs: string[] = await page.evaluate(
    (origin) =>
      Array.from(
        new Set(
          Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"))
            .map((a) => {
              const raw = a.getAttribute("href") ?? "";
              // A fragment is checked against the document, not the network.
              if (raw.startsWith("#")) return raw.length > 1 && document.getElementById(raw.slice(1)) === null ? `FRAGMENT_MISSING:${raw}` : "";
              try {
                const url = new URL(a.href);
                return url.origin === origin ? url.pathname + url.search : "";
              } catch {
                return "";
              }
            })
            .filter((h) => h !== ""),
        ),
      ),
    baseOrigin,
  );

  const observed: LinkObservation[] = [];
  for (const href of hrefs) {
    if (href.startsWith("FRAGMENT_MISSING:")) {
      // An in-page anchor pointing at an id that is not in the document: the
      // defect class the hero's old href="#graph-main" belonged to.
      observed.push({ href: href.replace("FRAGMENT_MISSING:", ""), status: 0 });
      continue;
    }
    if (!linkStatus.has(href)) {
      // Redirects ARE followed. Not following them meant a link that redirected
      // to a 404 passed, because deadLinks treats a 3xx as fine.
      const response = await page.request.get(href, { maxRedirects: 5, failOnStatusCode: false }).catch(() => null);
      linkStatus.set(href, response ? response.status() : 0);
    }
    observed.push({ href, status: linkStatus.get(href)! });
  }
  return observed;
}

async function collectImages(page: Page): Promise<ImageObservation[]> {
  // Lazy images below Chrome's load threshold are never requested, so a broken
  // one past the fold is invisible to every image check. Scroll to the bottom
  // and back before measuring so they enter the viewport and load.
  await page.evaluate(async () => {
    const step = window.innerHeight;
    // Bounded. An archive page can be tens of thousands of pixels tall, and an
    // unbounded walk at 60ms a step spent the whole case budget scrolling.
    const maxSteps = 25;
    for (let i = 0, y = 0; i < maxSteps && y < document.body.scrollHeight; i += 1, y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  // Bounded and non-fatal: a page whose network never settles still gets
  // measured, and whether its images finished is then visible in the
  // observations themselves rather than as a timeout with no data.
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});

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
      // Read from the attribute, because it decides how naturalWidth must be
      // interpreted. A w descriptor makes the browser set a pixel density and
      // report naturalWidth already divided by it.
      hasWidthDescriptorSrcset: /\d+w(\s|,|$)/.test(i.getAttribute("srcset") ?? ""),
    }));
  });
}

/**
 * Every element that renders its own text, with its resolved size. The floor is
 * NOT applied here: the first version filtered to `size >= 12` in the browser,
 * which meant widening that one comparison silenced the whole check while all
 * the control rows on `tinyText` kept passing. The collector reports, the
 * judgement decides.
 */
async function collectText(page: Page): Promise<TextObservation[]> {
  return page.evaluate(() => {
    const out: { selector: string; fontSizePx: number; text: string }[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
      const own = Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim().length > 0);
      if (!own) continue;
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const size = Number.parseFloat(style.fontSize);
      if (!Number.isFinite(size)) continue;
      const cls = el.classList.length > 0 ? `.${Array.from(el.classList).join(".")}` : "";
      out.push({ selector: `${el.tagName.toLowerCase()}${cls}`, fontSizePx: size, text: (el.textContent ?? "").trim() });
    }
    return out;
  });
}

async function widestOverflowingSelector(page: Page, viewportWidth: number): Promise<string> {
  return page.evaluate((width) => {
    let worst = { selector: "(no single element exceeds the viewport)", right: width };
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

/** Proves to the suite that the sweep executed rather than skipping. */
/**
 * Where each finished case leaves its marker.
 *
 * On disk, not in a module variable. Playwright restarts the worker after a
 * failure, which reset the old in-memory counter: a production run that passed
 * 16 cases still reported "no visual QA case completed", because the counter
 * only held cases since the last failure. A marker file survives the restart.
 * Markers older than this process are ignored, so a previous run cannot vouch
 * for this one.
 */
const CASE_MARKS = join("test-results", ".sweep-cases");
const RUN_START = Date.now();

function markCaseRan(name: string): void {
  mkdirSync(CASE_MARKS, { recursive: true });
  writeFileSync(join(CASE_MARKS, name.replace(/[^a-z0-9]+/gi, "-")), String(Date.now()));
}

function casesRanThisRun(): number {
  if (!existsSync(CASE_MARKS)) return 0;
  return readdirSync(CASE_MARKS).filter((f) => {
    const at = Number(readFileSync(join(CASE_MARKS, f), "utf8"));
    return Number.isFinite(at) && at >= RUN_START - 60_000;
  }).length;
}

// The commit this sweep is supposed to be measuring, when CI says so. Empty
// for a local run, where there is no deployment and nothing to pin.
const expectedCommit = process.env.E2E_EXPECT_COMMIT ?? "";

async function servedCommit(baseURL: string | undefined): Promise<string> {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  const res = await fetch(`${origin}/api/health`, { cache: "no-store" });
  const body = (await res.json()) as { commit?: unknown };
  return typeof body.commit === "string" ? body.commit : "";
}

test("the sweep is measuring the commit under test", async ({ baseURL }) => {
  // A pre-flight poll in CI proves only that one edge answered with the new
  // commit before the sweep started. This asserts it from inside the sweep,
  // against the same origin the cases load, so a sweep of the previous
  // deployment fails as itself rather than as a page defect.
  if (!expectedCommit) return;
  expect(await servedCommit(baseURL), `expected the deployment of ${expectedCommit}`).toBe(expectedCommit);
});

for (const route of ROUTES) {
  for (const { width, dpr } of VIEWPORTS) {
    test(`visual QA: ${route.path} at ${width}px dpr${dpr}`, async ({ browser, baseURL }) => {
      // Its own context, so width AND devicePixelRatio are both real. A project
      // viewport cannot set deviceScaleFactor after the fact, and keying the
      // sweep to a project name let a rename skip all of it silently.
      const context: BrowserContext = await browser.newContext({
        viewport: { width, height: 900 },
        deviceScaleFactor: dpr,
      });
      const page = await context.newPage();
      try {
        const problems: string[] = [];
        // Static assets the page fetched, to catch a file downloaded twice.
        // Query strings are stripped: Next appends a deployment id that is the
        // same on both requests, but keeping it would make any cache-busted
        // pair look like two different files.
        const assetRequests: string[] = [];
        page.on("request", (req) => {
          if (/\.(woff2?|js|css|png|jpe?g|svg|webp|avif)(\?|$)/.test(req.url())) {
            assetRequests.push(req.url().split("?")[0]!);
          }
        });
        page.on("console", (msg) => {
          // Warnings count. The only one this site produced was an
          // "Unrecognized feature: 'interest-cohort'" from a Permissions-Policy
          // directive for an API Chrome removed, on all 27 pages measured, and
          // that directive is gone. A warning on every page is exactly where a
          // real one goes unread.
          if (msg.type() === "error" || msg.type() === "warning") problems.push(`${msg.type()}: ${msg.text()}`);
        });
        page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
        page.on("requestfailed", (req) => {
          const failure = req.failure()?.errorText ?? "unknown";
          if (!/ERR_ABORTED/.test(failure)) problems.push(`failed request: ${req.url()} (${failure})`);
        });

        const response = await page.goto(route.path);
        expect(response, `${route.path} returned no response`).not.toBeNull();
        expect(response!.status(), `${route.path} status`).toBe(200);
        await page.waitForLoadState("networkidle");

        const origin = new URL(baseURL ?? "http://localhost:3000").origin;
        const images = await collectImages(page);
        const links = await collectLinkStatuses(page, origin);
        const h1Texts = await page.locator("h1").allTextContents();
        const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        const text = await collectText(page);
        const controls = await collectControls(page);
        const measuredDpr = await page.evaluate(() => window.devicePixelRatio);

        // A sweep that collected nothing reports clean. These guards are the
        // difference between "no defects" and "no measurement".
        expect(measuredDpr, "the context did not take the requested device pixel ratio").toBe(dpr);
        expect(links.length, `collected no links on ${route.path}: the collector is broken, not the page`).toBeGreaterThan(0);
        expect(text.length, `collected no text on ${route.path}`).toBeGreaterThan(5);
        expect(controls.length, `collected no controls on ${route.path}: the collector is broken, not the page`).toBeGreaterThan(0);
        if (route.mustHaveImage) {
          // /, /node/manchester and /node/photograph-no-1012 each render a
          // photograph. Zero images there means the database call failed and the
          // page fell back to an empty state, which the route swallows — not
          // that the images are sound.
          expect(images.length, `${route.path} rendered no images: the data layer failed, so the image checks measured nothing`).toBeGreaterThan(0);
        }

        const widest = scrollWidth - width > 2 ? await widestOverflowingSelector(page, width) : "";

        const defects: Defect[] = [
          ...consoleDefects(problems, IGNORED_CONSOLE),
          ...duplicateRequests(assetRequests),
          ...brokenImages(images),
          ...missingAltText(images),
          ...upscaledImages(images),
          ...invisibleImages(images),
          ...deadLinks(links),
          ...headingDefect(route.path, h1Texts),
          ...tinyText(text),
          ...overflowDefect(scrollWidth, width, widest, 2),
          ...unreachableControls(controls),
        ];

        const report = formatDefects(`${route.path} (dpr ${dpr})`, width, defects);
        expect(report, report).toBe("");
        markCaseRan(`${route.path}-${width}-${dpr}`);
      } finally {
        await context.close();
      }
    });
  }
}

test("the sweep actually ran, against the build it claimed", async ({ baseURL }) => {
  // The guard against the whole file skipping and exiting green. It runs last
  // because Playwright orders tests by declaration within a file. It also
  // re-reads the served commit, so an alias that moved under the sweep is
  // reported as that, and not as a page defect in the new commit.
  expect(casesRanThisRun(), "no visual QA case completed: the sweep was skipped or every case failed before its assertions").toBeGreaterThan(0);
  if (!expectedCommit) return;
  expect(await servedCommit(baseURL), `the deployment moved under the sweep: it began on ${expectedCommit}`).toBe(expectedCommit);
});
