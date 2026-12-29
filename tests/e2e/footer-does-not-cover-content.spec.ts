import { expect, test } from "@playwright/test";

// The footer is position: fixed, so it covers the bottom of the viewport at
// every scroll position on every route. The previous check asked only whether
// a shell's bottom padding was at least the footer's height, and it visited
// four routes at two widths. Three of the six shells never read the variable at
// all (.lh on the homepage, .gw on /explore, .oa-screen.oa-prose on
// /contribute), and the footer is taller at 320 and 360 than at 390 because it
// wraps to more rows — so the one width it was measured at was the one width
// where the number happened to fit.
//
// This measures the thing itself: after scrolling to the end, is any element
// that carries text or takes a click underneath the footer?

const ROUTES = [
  "/",
  "/explore",
  "/contribute",
  "/search?q=Manchester",
  "/category/books",
  "/node/alan-turing",
  "/login",
  "/profile",
] as const;

// 320 is WCAG 1.4.10's reflow width, 360 the commonest Android, 390 the sweep's
// phone, 414 a large phone, 768 a tablet, 1280 the desktop project's width.
const WIDTHS = [320, 360, 390, 414, 768, 1280] as const;

type Covered = { text: string; tag: string; by: number };

test.describe("the fixed footer covers nothing, at any width, on any route", () => {
  for (const route of ROUTES) {
    for (const width of WIDTHS) {
      test(`${route} at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: width < 500 ? 568 : 800 });
        await page.goto(route);
        await page.waitForLoadState("networkidle");

        const result = await page.evaluate(() => {
          const foot = [...document.querySelectorAll("footer.oa-foot")].at(-1) as HTMLElement | undefined;
          if (!foot) return null;

          // Scroll every scroll container to its end: the shells are absolutely
          // positioned with their own overflow, so the window may not scroll.
          for (const el of [document.scrollingElement, ...document.querySelectorAll("*")]) {
            const node = el as HTMLElement;
            if (node && node.scrollHeight > node.clientHeight + 1) node.scrollTop = node.scrollHeight;
          }
          return null;
        });
        expect(result, "no footer rendered").toBeNull();
        await page.waitForTimeout(250);

        const covered = (await page.evaluate(() => {
          const foot = [...document.querySelectorAll("footer.oa-foot")].at(-1) as HTMLElement;
          const footBox = foot.getBoundingClientRect();
          const out: Covered[] = [];
          for (const el of document.querySelectorAll("a, button, p, li, h1, h2, h3, dd, dt, span, time, label, input")) {
            const node = el as HTMLElement;
            if (foot.contains(node)) continue;
            // A fixed control is meant to float over the page.
            let fixed = false;
            for (let n: HTMLElement | null = node; n; n = n.parentElement) {
              if (getComputedStyle(n).position === "fixed") { fixed = true; break; }
            }
            if (fixed) continue;
            // Only leaves, so a wrapper is not reported for its child's text.
            if (node.querySelector("a, button, p, li, h1, h2, h3, dd, dt, span, time, label, input")) continue;
            const text = (node.textContent ?? "").trim();
            const interactive = node.tagName === "A" || node.tagName === "BUTTON" || node.tagName === "INPUT";
            if (text === "" && !interactive) continue;
            const box = node.getBoundingClientRect();
            if (box.width === 0 || box.height === 0) continue;
            if (box.top > footBox.bottom || box.bottom < footBox.top) continue;
            const by = Math.round((box.bottom - footBox.top) * 10) / 10;
            if (by <= 0) continue;
            out.push({ tag: node.tagName.toLowerCase(), text: text.slice(0, 50), by });
          }
          return out;
        })) as Covered[];

        expect(
          covered.map((c) => `${c.tag} "${c.text}" is ${c.by}px under the footer`),
        ).toEqual([]);
      });
    }
  }
});

test.describe("the reserved height survives the archive growing", () => {
  // The footer prints "N things · M links", so it grows with the archive. The
  // reserved height was set from a measurement taken at 270 entries and at one
  // width, and was already too small at 320 and 360 on the day it was written.
  // The stated target is 2.3 million entries.
  for (const width of [320, 360, 390, 414, 768] as const) {
    test(`at ${width}px with 2.3 million entries, the footer still fits what is reserved`, async ({ page }) => {
      await page.setViewportSize({ width, height: width < 500 ? 568 : 800 });
      await page.goto("/");
      const measured = await page.evaluate(() => {
        const foot = [...document.querySelectorAll("footer.oa-foot")].at(-1) as HTMLElement;
        for (const node of foot.childNodes) {
          if (node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").includes("things")) {
            node.textContent = "2,300,000 things · 11,500,000 links · ";
          }
        }
        const reserved = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--oa-foot-h"));
        return { height: foot.getBoundingClientRect().height, reserved };
      });
      expect(measured.reserved).toBeGreaterThan(0);
      expect(
        measured.height,
        `the footer needs ${measured.height}px and ${measured.reserved}px is reserved`,
      ).toBeLessThanOrEqual(measured.reserved);
    });
  }
});
