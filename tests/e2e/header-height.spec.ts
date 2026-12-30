import { expect, test } from "@playwright/test";

/**
 * --oa-head-h is a promise about a position: fixed bar, and nothing was keeping it.
 *
 * Every shell clears the header by that variable: `.oa-content-shell` pads by it,
 * `.gw` insets by it, `.nd` pads by it. So a bar taller than the variable puts page
 * content under the header, and a variable taller than the bar leaves a band of
 * dead space at the top of every route. The value was set per breakpoint by hand
 * and measurement found it wrong at six of nine widths: declared 100px while the
 * bar rendered 116px at 640, 700 and 768, and declared 56px while it rendered 71px
 * at 1180. Content was under the header on every route at those widths.
 *
 * The nav is now a <details> disclosure below 1280px, so the bar is one constant
 * 56px everywhere and the panel hangs below it instead of growing it. This holds
 * the rendered bar against the variable at the widths the reflow spec checks, with
 * the panel both closed and open, so the two cannot drift apart again.
 */
const WIDTHS = [320, 390, 480, 640, 700, 768, 1024, 1180, 1280, 1440] as const;

/** One route per shell: `.gw` (graph), `.oa-content-shell` (prose), `.nd` (node). */
const ROUTES = ["/", "/governance", "/node/manchester-ship-canal"] as const;

async function measure(page: import("@playwright/test").Page) {
  return page.evaluate(() => {
    const bar = document.querySelector<HTMLElement>(".oa-brand")!;
    const declared = getComputedStyle(document.documentElement)
      .getPropertyValue("--oa-head-h").trim();
    return {
      declared: Number(declared.replace("px", "")),
      rendered: bar.getBoundingClientRect().height,
    };
  });
}

for (const width of WIDTHS) {
  for (const route of ROUTES) {
    test(`header bar is no taller than --oa-head-h at ${width}px on ${route}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(route);
      // The mono fallback measured the eight labels 62px narrower than the loaded
      // face, which moved the fit width by a whole breakpoint.
      await page.evaluate(() => document.fonts.ready);

      const closed = await measure(page);
      expect(
        closed.rendered,
        `${route} at ${width}px: bar ${closed.rendered}px vs --oa-head-h ${closed.declared}px`,
      ).toBeLessThanOrEqual(closed.declared + 0.5);

      // Opening the disclosure must not grow the bar: the panel is absolutely
      // positioned below it precisely so the variable stays true while it is open.
      await page.evaluate(() => {
        const d = document.querySelector<HTMLDetailsElement>("details.oa-navmenu");
        if (d) d.open = true;
      });
      const open = await measure(page);
      expect(
        open.rendered,
        `${route} at ${width}px with the menu open: bar ${open.rendered}px vs --oa-head-h ${open.declared}px`,
      ).toBeLessThanOrEqual(open.declared + 0.5);
    });
  }
}

test("every nav link is reachable once the disclosure is open at the 320px floor", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);

  const nav = page.locator(".oa-navmenu > nav[aria-label='Primary navigation']");
  await expect(nav).toBeHidden();
  await page.locator(".oa-navmenu-toggle").click();
  await expect(nav).toBeVisible();

  // A fixed element that overflows cannot be scrolled to, so a link past the right
  // edge is gone, not awkward. Four of the eight were off-screen here when the nav
  // was an inline row.
  const offScreen = await page.evaluate(() => {
    const links = [...document.querySelectorAll<HTMLAnchorElement>(".oa-navmenu a")];
    return links
      .filter((a) => {
        const r = a.getBoundingClientRect();
        return r.right > window.innerWidth + 0.5 || r.left < -0.5 || r.height < 23.5;
      })
      .map((a) => `${a.textContent?.trim()} @ ${Math.round(a.getBoundingClientRect().height)}px`);
  });
  expect(offScreen, "links off-screen or under the 24px target floor").toEqual([]);
  await expect(nav.locator("a")).toHaveCount(8);
});

test("the eight items are an inline row, with no toggle, from 1280px", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);

  await expect(page.locator(".oa-navmenu-toggle")).toBeHidden();
  // Chrome 131 and later hide closed <details> content with content-visibility on
  // ::details-content, which no display rule overrides; the stylesheet turns that
  // off at this width. Without that line the whole nav is invisible on desktop.
  const nav = page.locator(".oa-navmenu > nav[aria-label='Primary navigation']");
  await expect(nav).toBeVisible();
  await expect(nav.locator("a")).toHaveCount(8);

  const rows = await page.evaluate(() => {
    const tops = [...document.querySelectorAll<HTMLAnchorElement>(".oa-navmenu a")]
      .map((a) => Math.round(a.getBoundingClientRect().top));
    return new Set(tops).size;
  });
  expect(rows, "the eight labels should sit on one row at 1280px").toBe(1);
});

/**
 * The other half of the same promise: content has to clear the bar, not just the
 * bar fit the variable.
 *
 * .oa-prose padded its top by a bare 2.5rem while the header is a 56px fixed bar,
 * so the h1 began 16px underneath it and its glyphs were clipped in a real render
 * at 390, 768 and 1440. The defect was already live on /contribute before the six
 * specification pages inherited the same wrapper.
 */
const PROSE_ROUTES = [
  "/contribute",
  "/what-we-believe",
  "/who-we-are",
  "/governance",
  "/learn",
  "/data-and-licences",
  "/contact",
] as const;

for (const route of PROSE_ROUTES) {
  for (const width of [390, 768, 1440] as const) {
    test(`the fixed header does not cover the first heading on ${route} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(route);
      await page.evaluate(() => document.fonts.ready);

      const geometry = await page.evaluate(() => {
        const bar = document.querySelector<HTMLElement>(".oa-brand")!.getBoundingClientRect();
        const h1 = document.querySelector<HTMLElement>("h1")!.getBoundingClientRect();
        return { barBottom: bar.bottom, headingTop: h1.top, scrollY: window.scrollY };
      });
      expect(geometry.scrollY, "measured at the top of the page").toBe(0);
      expect(
        geometry.headingTop,
        `heading starts at ${geometry.headingTop}px, under a header ending at ${geometry.barBottom}px`,
      ).toBeGreaterThanOrEqual(geometry.barBottom);
    });
  }
}

// The loop above passed on its first run, which on its own is indistinguishable
// from an assertion that cannot fail. This makes the bar genuinely taller than the
// variable and requires the SAME expression to object.
test("CONTROL the height check catches a bar taller than the variable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);

  const before = await measure(page);
  expect(before.rendered).toBeLessThanOrEqual(before.declared + 0.5);

  await page.evaluate(() => {
    document.querySelector<HTMLElement>(".oa-brand")!.style.minHeight = "140px";
  });
  const after = await measure(page);
  expect(after.declared).toBe(before.declared);
  expect(after.rendered).toBeGreaterThan(after.declared + 0.5);
});
