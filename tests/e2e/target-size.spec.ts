import { expect, test } from "@playwright/test";

// WCAG 2.2 AA, 2.5.8 Target Size (Minimum): a pointer target is at least 24 by 24
// CSS pixels, unless a 24px circle centred on it touches no other target's circle
// (the spacing exception), or the target is a link inside a sentence of text (the
// inline exception). Measured in the real browser, because a stylesheet scan
// cannot see what a target actually renders as.
//
// The stylesheet scan in tests/unit/type-and-target-floor.test.ts pins one
// declaration (.oa-brandmark). It reported clean while the node-page table of
// contents rendered links 18 and 19 CSS pixels tall.

type Target = { tag: string; cls: string; label: string; w: number; h: number; x: number; y: number; inline: boolean };

const SELECTOR = 'a[href], button, [role="button"], input[type="submit"], summary';

test.describe("every pointer target clears the 24px floor or is spaced clear of its neighbours", () => {
  for (const route of ["/node/alan-turing", "/explore", "/", "/search"] as const) {
    test(`${route} has no undersized, crowded target`, async ({ page }) => {
      await page.goto(route);
      await page.waitForLoadState("domcontentloaded");

      const targets = await page.evaluate((selector) => {
        const seen: Target[] = [];
        for (const el of document.querySelectorAll(selector)) {
          const box = el.getBoundingClientRect();
          if (box.width === 0 || box.height === 0) continue;
          const style = getComputedStyle(el);
          if (style.visibility === "hidden" || style.display === "none") continue;
          if ((el as HTMLButtonElement).disabled) continue;
          // 2.5.8's inline exception: a link in a run of prose.
          const parent = el.parentElement;
          const inline = el.tagName === "A" && parent !== null && ["P", "LI", "SPAN", "TD"].includes(parent.tagName)
            && (parent.textContent ?? "").trim().length > (el.textContent ?? "").trim().length + 8;
          seen.push({
            tag: el.tagName.toLowerCase(),
            cls: (el.getAttribute("class") ?? el.parentElement?.getAttribute("class") ?? "none"),
            label: ((el.getAttribute("aria-label") ?? el.textContent) ?? "").trim().slice(0, 40),
            w: box.width, h: box.height, x: box.x, y: box.y, inline,
          });
        }
        return seen;
      }, SELECTOR) as Target[];

      expect(targets.length, "found no targets, so this test read nothing").toBeGreaterThan(3);

      // The spacing exception, applied the way axe applies it: an undersized
      // target passes only if no other target lies within 24px of it.
      const gap = (a: Target, b: Target) =>
        Math.max(0, Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w))) +
        Math.max(0, Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h)));

      const failures = targets
        .filter((t) => !t.inline && (t.w < 24 || t.h < 24))
        .filter((t) => targets.some((other) => other !== t && gap(t, other) < 24))
        .map((t) => `${t.tag}.${t.cls} "${t.label}" is ${t.w.toFixed(1)}x${t.h.toFixed(1)}`);

      expect(failures).toEqual([]);
    });
  }
});
