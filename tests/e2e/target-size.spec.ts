import { expect, test } from "@playwright/test";

// WCAG 2.2 AA, 2.5.8 Target Size (Minimum), applied literally rather than by a
// heuristic: an undersized target passes when a 24px-diameter circle centred on
// it intersects no other target's circle. The first version of this spec asked
// instead whether any other target's BOX came within 24px, and excused the rest
// with a guess about which links sit in prose. That gave both kinds of wrong
// answer: it failed 2 compliant links on /search?q=Manchester, 5 on
// /category/books and 1 on /login, while axe-core and the literal rule report
// none; and it visited /search with no query, so it measured a page with no
// results on it.
//
// It also could not see the defect that matters most here. A target can be the
// right size and still be unclickable because something is drawn over it: on
// /explore at 1280 the "Ask" button sits under the "Atlas" tab, so a click at
// the centre of Ask lands on Atlas. That is checked with elementFromPoint.

const ROUTES = [
  "/",
  "/explore",
  "/search?q=Manchester",
  "/category/books",
  "/node/alan-turing",
  "/login",
  // .oa-table renders a link grid inside a horizontally scrollable block and
  // .oa-quote an attribution form; both are new link contexts.
  "/who-we-are",
  "/data-and-licences",
] as const;

const SELECTOR = 'a[href], button, [role="button"], input, select, textarea, summary';
const MIN = 24;

type Target = { tag: string; label: string; w: number; h: number; cx: number; cy: number };
type Report = { undersized: string[]; covered: string[]; counted: number };

test.describe("every pointer target is big enough, spaced, and actually clickable", () => {
  for (const route of ROUTES) {
    test(`${route}`, async ({ page }) => {
      await page.goto(route);
      await page.waitForLoadState("networkidle");

      const report = (await page.evaluate(
        ({ selector, min }) => {
          const targets: (Target & { el: Element })[] = [];
          for (const el of document.querySelectorAll(selector)) {
            const node = el as HTMLElement;
            if (node.hasAttribute("disabled")) continue;
            if ((node as HTMLInputElement).type === "hidden") continue;
            const style = getComputedStyle(node);
            if (style.visibility === "hidden" || style.display === "none" || style.pointerEvents === "none") continue;
            // Skip anything inside a visually-hidden container. /explore keeps a
            // full keyboard and screen-reader list of every node clipped to 1px
            // behind the canvas, and it opens on focus. Its buttons still report
            // a box, so without this they read as targets covered by the canvas.
            let clipped = false;
            for (let n: HTMLElement | null = node; n; n = n.parentElement) {
              const s2 = getComputedStyle(n);
              const box2 = n.getBoundingClientRect();
              if (s2.clip === "rect(0px, 0px, 0px, 0px)" || (box2.width <= 1 && box2.height <= 1 && s2.overflow === "hidden")) {
                clipped = true;
                break;
              }
            }
            if (clipped) continue;
            const box = node.getBoundingClientRect();
            if (box.width === 0 || box.height === 0) continue;
            if (box.bottom < 0 || box.top > innerHeight || box.right < 0 || box.left > innerWidth) continue;
            targets.push({
              el,
              tag: node.tagName.toLowerCase(),
              label: ((node.getAttribute("aria-label") ?? node.textContent) ?? "").trim().slice(0, 40),
              w: box.width,
              h: box.height,
              cx: box.left + box.width / 2,
              cy: box.top + box.height / 2,
            });
          }

          // 2.5.8's spacing exception, as the standard words it: a circle of
          // diameter 24 centred on the target touches no other target's circle.
          const undersized: string[] = [];
          for (const t of targets) {
            if (t.w >= min && t.h >= min) continue;
            const crowded = targets.some(
              (other) => other !== t && Math.hypot(other.cx - t.cx, other.cy - t.cy) < min,
            );
            if (crowded) undersized.push(`${t.tag} "${t.label}" is ${t.w.toFixed(1)}x${t.h.toFixed(1)} and crowded`);
          }

          // Occlusion. Each target is first scrolled to the middle of the
          // viewport: the fixed footer covers the bottom strip at every scroll
          // position, so testing where a target happens to sit on load reports
          // every link near the end of the page as unreachable when scrolling
          // would bring it into the clear. What remains is a target that is
          // covered no matter where the page is scrolled to.
          const covered: string[] = [];
          for (const t of targets) {
            t.el.scrollIntoView({ block: "center", inline: "center" });
            const box = t.el.getBoundingClientRect();
            const cx = box.left + box.width / 2;
            const cy = box.top + box.height / 2;
            if (cx < 0 || cy < 0 || cx > innerWidth || cy > innerHeight) continue;
            const hit = document.elementFromPoint(cx, cy);
            if (!hit) continue;
            if (hit === t.el || t.el.contains(hit) || hit.contains(t.el)) continue;
            const over = (hit.getAttribute("aria-label") ?? hit.textContent ?? hit.tagName).trim().slice(0, 30);
            covered.push(`${t.tag} "${t.label}" is covered by "${over || hit.tagName.toLowerCase()}"`);
          }

          return { undersized, covered, counted: targets.length };
        },
        { selector: SELECTOR, min: MIN },
      )) as Report;

      expect(report.counted, "found no targets, so this test read nothing").toBeGreaterThan(3);
      expect(report.undersized).toEqual([]);
      expect(report.covered).toEqual([]);
    });
  }
});
