import { expect, test } from "@playwright/test";
import { collectControls } from "../support/collect-controls";
import { unreachableControls } from "../support/visual-checks";

/**
 * Control rows for the control collector itself.
 *
 * A browser collector that quietly measures nothing reports a clean page, and
 * this one did exactly that: an adversarial review proved it was skipping 86 of
 * the 89 controls on /node/manchester because its clip walk counted `body`,
 * which is one viewport tall and is the page's scroller. A second guard exempted
 * ancestors, which hid a full-viewport overlay painted by body::after. Neither
 * fault showed up as a failure anywhere, because the only guard in the sweep is
 * that at least one control was collected.
 *
 * These rows inject each fault into a real page and require the collector to
 * object. They are deliberately in e2e and not unit: the faults live in layout,
 * and only a browser can see layout.
 */
test.describe("the control collector", () => {
  test("sees most of a long page, not just the first screenful", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/node/manchester");
    const controls = await collectControls(page);
    // 89 at the time of writing. A clip walk that counts body returns 3.
    expect(controls.length, "the collector is only seeing the first screenful").toBeGreaterThan(20);
    expect(unreachableControls(controls), "a correct page has no unreachable control").toEqual([]);
  });

  test("CONTROL reports every control when the fixed header is made full height", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/node/manchester");
    // Through CSSOM, not addStyleTag: the site serves a strict style-src with a
    // nonce, so Playwright cannot inject a stylesheet. Setting .style directly
    // is not governed by style-src.
    await page.evaluate(() => {
      (document.querySelector(".oa-brand") as HTMLElement).style.height = "100vh";
    });
    const controls = await collectControls(page);
    expect(controls.length).toBeGreaterThan(20);
    const defects = unreachableControls(controls);
    expect(defects.length, "a header covering the whole viewport must cover every control").toBe(controls.length);
  });

  test("CONTROL reports a control whose hit result is one of its own ancestors", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/node/manchester");
    // pointer-events:none makes elementFromPoint return the nearest ancestor
    // that accepts events, so the hit result IS an ancestor. That is both a real
    // defect (the control cannot be clicked) and the exact shape the removed
    // ancestor exemption used to hide.
    await page.evaluate(() => {
      const main = document.getElementById("main-content")!;
      for (const el of Array.from(main.querySelectorAll<HTMLElement>("a[href], button"))) {
        el.style.pointerEvents = "none";
      }
    });
    const controls = await collectControls(page);
    expect(controls.length).toBeGreaterThan(20);
    const defects = unreachableControls(controls);
    expect(defects.length, "an ancestor hit must not be exempt").toBe(controls.length);
  });

  test("CONTROL a wrapped inline link is probed on its first line, not its box centre", async ({ page }) => {
    // A link that wraps spans every line it occupies, so its bounding-box centre
    // can fall in the gap between lines and hit-test to the parent LI. Mutation
    // testing showed that swapping the first-line-box probe back to the bounding
    // box passed every other row here, so this row exists to kill that mutant.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/search?q=Manchester");
    await page.waitForLoadState("networkidle");
    const wrapped = await page.evaluate(() => {
      const main = document.getElementById("main-content")!;
      return Array.from(main.querySelectorAll<HTMLElement>("a[href]"))
        .filter((a) => a.getClientRects().length > 1).length;
    });
    expect(wrapped, "no link wraps at 390px, so this row would prove nothing").toBeGreaterThan(0);
    const controls = await collectControls(page);
    expect(controls.length).toBeGreaterThan(0);
    expect(unreachableControls(controls), "a wrapped link is reachable on its first line").toEqual([]);
  });

  test("CONTROL a genuinely clipped list is still skipped, not reported", async ({ page }) => {
    // The /explore accessible list in Graph mode: 270 buttons sharing one
    // clipped rect inside an overflow:hidden container. Skipping them is the
    // behaviour the clip walk exists for, and it must survive the body fix.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/explore");
    await page.waitForLoadState("networkidle");
    const controls = await collectControls(page);
    expect(controls.length).toBeGreaterThan(0);
    expect(unreachableControls(controls)).toEqual([]);
  });
});
