import { expect, test } from "@playwright/test";

/**
 * WCAG 2.2 1.4.10 Reflow applies to every page, not to the homepage.
 *
 * This loop checked `/` only, at 390, 768 and 1440 - the same three widths the
 * visual sweep uses - so no route with its own layout was ever measured for
 * horizontal overflow, and no width between 390 and 768 was measured at all.
 * `.nd-card` on a node page is `flex: none; width: 230px` inside a scroll-snap
 * row, and the bands around 480 and 700 are where a fixed-width child in a
 * flex row stops fitting. 320 is the reflow floor the success criterion names.
 */
const REFLOW_WIDTHS = [320, 390, 480, 700, 768, 1440] as const;

const ROUTES = [
  "/",
  "/explore",
  "/search?q=Manchester",
  "/category/books",
  "/node/manchester-ship-canal",
  "/contribute",
  "/login",
  // The six routes the specification's eight-item nav fixes. They render through
  // .oa-content-shell with .oa-prose furniture - tables, blockquotes and long
  // headings - none of which existed on a measured route before 30 December 2026.
  "/what-we-believe",
  "/who-we-are",
  "/governance",
  "/learn",
  "/data-and-licences",
  "/contact",
] as const;

for (const width of REFLOW_WIDTHS) {
  for (const route of ROUTES) {
    test(`has no horizontal overflow at ${width}px on ${route}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(route);

      // documentElement.scrollWidth, not body: a child that escapes the viewport
      // widens the document even when body is clipped. One pixel of slack for
      // sub-pixel rounding at fractional device widths.
      const overflow = await page.evaluate(() => ({
        doc: document.documentElement.scrollWidth,
        widest: [...document.querySelectorAll<HTMLElement>("body *")]
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { tag: el.tagName.toLowerCase(), cls: el.className?.toString().slice(0, 60) ?? "", right: Math.round(r.right) };
          })
          .filter((x) => x.right > document.documentElement.clientWidth + 1)
          .sort((a, b) => b.right - a.right)
          .slice(0, 5),
      }));
      expect(
        overflow.doc,
        `${route} at ${width}px overflows; widest escaping elements: ${JSON.stringify(overflow.widest)}`,
      ).toBeLessThanOrEqual(width + 1);
    });
  }
}

// Every one of the 42 cases above passed on the first run, which on its own is
// indistinguishable from a detector that matches nothing. This injects a wider
// element than the viewport and requires the SAME expression to see it.
test("CONTROL the overflow measurement catches an element that does overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/");
  const before = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(before).toBeLessThanOrEqual(391);

  await page.evaluate(() => {
    const wide = document.createElement("div");
    wide.id = "overflow-control";
    wide.style.width = "3000px";
    wide.style.height = "4px";
    document.body.append(wide);
  });

  const after = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth,
    widest: [...document.querySelectorAll<HTMLElement>("body *")]
      .map((el) => ({ id: el.id, right: Math.round(el.getBoundingClientRect().right) }))
      .filter((x) => x.right > document.documentElement.clientWidth + 1)
      .sort((a, b) => b.right - a.right)
      .slice(0, 5),
  }));
  expect(after.doc, "3000px of injected width did not widen the document").toBeGreaterThan(391);
  expect(after.widest.map((w) => w.id)).toContain("overflow-control");
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 768, height: 900 },
  { width: 1440, height: 900 },
]) {
  test(`names its landmarks at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");

    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByRole("contentinfo")).toBeVisible();
  });
}

test("supports keyboard list navigation and named landmarks", async ({ page }) => {
  await page.goto("/explore");

  // Below 1280px the primary nav is a <details> disclosure, so it is hidden until
  // the Menu button opens it. The landmark still has to exist and be reachable at
  // both widths this suite runs - desktop-chrome and mobile-390 - so the toggle's
  // own visibility decides which, rather than hard-coding one of them.
  const toggle = page.locator(".oa-navmenu-toggle");
  if (await toggle.isVisible()) await toggle.click();
  await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeVisible();
  // Then closed again: the open panel overlays the view controls below it, so
  // leaving it open timed the next click out on actionability rather than failing
  // on anything to do with landmarks.
  if (await toggle.isVisible()) await toggle.click();
  // One main landmark, owned by the root layout, on every route. /explore used
  // to render a second one of its own.
  await expect(page.getByRole("main")).toHaveAttribute("id", "main-content");
  await expect(page.getByRole("group", { name: "Graph or list view" })).toBeVisible();

  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Graph results" })).toBeVisible();
  await expect(page.getByRole("button", { name: "List", exact: true })).toHaveAttribute("aria-pressed", "true");

  const nodeButtons = page.locator(".oa-node-button");
  if (await nodeButtons.count() > 0) {
    await nodeButtons.first().focus();
    await expect(nodeButtons.first()).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("complementary")).toBeVisible();
    await page.getByRole("button", { name: "Close selected node" }).click();
  }
});

test("reduced motion is respected and can be switched on", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/explore");

  // The Motion toggle's aria-pressed reports whether motion is ENABLED. With the OS
  // preferring reduced motion, it must initialise OFF (pressed=false, "Motion off"),
  // then let the visitor opt back into motion.
  const motion = page.getByRole("button", { name: /Motion/ });
  await expect(motion).toHaveAttribute("aria-pressed", "false");
  await expect(motion).toHaveText(/Motion off/);
  await motion.click();
  await expect(motion).toHaveAttribute("aria-pressed", "true");
  await expect(motion).toHaveText(/Motion on/);
});
