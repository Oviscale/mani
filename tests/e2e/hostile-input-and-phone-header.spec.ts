import { expect, test } from "@playwright/test";

// Read-only. Never POSTs. Every case here FAILED against production at c0937ad
// on 29 Dec 2026 before the fix, which is the baseline that makes it a test.

test.describe("search survives hostile query strings", () => {
  for (const [name, query] of [
    ["a NUL byte", "q=%00"],
    ["a NUL byte inside a word", "q=Man%00chester"],
    ["a repeated parameter", "q=a&q=b"],
  ] as const) {
    test(`/search with ${name} renders, not a 500`, async ({ request }) => {
      const response = await request.get(`/search?${query}`);
      expect(response.status()).toBe(200);
      expect(await response.text()).toContain("Search Manchester");
    });
  }

  test("CONTROL an ordinary search still finds entries", async ({ request }) => {
    const response = await request.get("/search?q=Manchester");
    expect(response.status()).toBe(200);
    expect(await response.text()).toMatch(/href="\/node\/manchester"/);
  });
});

test.describe("the header fits a phone", () => {
  // 320 is the WCAG 1.4.10 reflow width, 360 the commonest Android width, and
  // 390 the width the visual sweep uses. At all three the Profile link ended at
  // x=410: clipped by 20px at 390, by 50px of its 62 at 360, and entirely off
  // the screen at 320. The header is position: fixed, so it cannot be scrolled
  // into view, and the document reports no horizontal overflow because of it.
  for (const width of [320, 360, 390]) {
    test(`every header link is wholly inside a ${width}px viewport`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/login");
      const boxes = await page.locator("header.oa-brand a").evaluateAll((links) =>
        links.map((a) => { const r = a.getBoundingClientRect(); return { text: (a.textContent ?? "").trim(), left: r.left, right: r.right, width: r.width, height: r.height }; }));
      expect(boxes.map((b) => b.text)).toEqual(["Oviscale", "Home", "Explore", "Contribute", "Profile"]);
      for (const box of boxes) {
        expect(box.left, `${box.text} left edge`).toBeGreaterThanOrEqual(0);
        expect(box.right, `${box.text} right edge`).toBeLessThanOrEqual(width);
        // WCAG 2.5.8: the fix must not buy the space by shrinking the targets.
        expect(box.width, `${box.text} width`).toBeGreaterThanOrEqual(24);
        expect(box.height, `${box.text} height`).toBeGreaterThanOrEqual(24);
      }
      // No two links may overlap to make room either.
      boxes.slice(1).forEach((box, i) => expect(box.left, `${box.text} overlaps its neighbour`).toBeGreaterThanOrEqual(boxes[i]?.right ?? Infinity));
    });
  }
});

test("the sign-in page's way out leads somewhere that exists", async ({ page }) => {
  // "Continue without an account" pointed at /#contribute. The homepage has no
  // element with that id, so the link dropped the visitor at the top of the
  // landing page with no contribution form in sight.
  await page.goto("/login");
  const href = await page.getByRole("link", { name: /Continue without an account/ }).getAttribute("href");
  expect(href).not.toBeNull();
  const target = new URL(href!, page.url());
  // An empty href resolves to /login itself and answers 200, so "the link
  // leads somewhere that exists" passed with the way out leading nowhere.
  // Found by mutation: it has to leave the page AND arrive at the form.
  expect(target.pathname, "the way out does not leave /login").not.toBe("/login");
  const response = await page.goto(target.toString());
  expect(response?.status()).toBe(200);
  if (target.hash) await expect(page.locator(`[id="${target.hash.slice(1)}"]`)).toHaveCount(1);
  // /contribute offers a button that opens the panel rather than a bare form,
  // so the check is that the sign-in page is genuinely behind us.
  await expect(page.locator("#login-heading")).toHaveCount(0);
});

test.describe("the fixed footer does not sit on top of the last line of a page", () => {
  // The footer is position: fixed with a 60px min-height and a 1px top border,
  // so it covers the bottom 61px of the viewport at every scroll position. The
  // scrolling shells reserved less than that (56px at a phone width, 32px on the
  // simple pages), so at maximum scroll the last element was underneath it.
  // Measured at the deployed build: 1.2px to 5.2px of overlap on /search,
  // /category, /login and /profile.
  //
  // The reserved padding is asserted as well as the overlap, because a page
  // whose content is too short to scroll cannot show the overlap and would
  // otherwise pass while still being built wrong.
  for (const route of ["/search", "/category/books", "/login", "/profile"] as const) {
    test(`${route} reserves the footer's height and scrolls clear of it`, async ({ page }) => {
      await page.goto(route);
      // The root layout renders a bare <footer class="oa-foot"> as the Suspense
      // fallback, so the real one is the last match, not the first.
      await expect(page.locator("footer.oa-foot").last()).toBeVisible();

      const measured = await page.evaluate(() => {
        const foot = [...document.querySelectorAll("footer.oa-foot")].at(-1);
        const shell = document.querySelector(".oa-content-shell, .oa-simple-page");
        if (!foot || !shell) return null;
        const footHeight = foot.getBoundingClientRect().height;
        const reserved = parseFloat(getComputedStyle(shell).paddingBottom);
        const scroller = shell.scrollHeight > shell.clientHeight ? shell : document.scrollingElement!;
        const scrollable = scroller.scrollHeight - scroller.clientHeight > 1;
        scroller.scrollTop = scroller.scrollHeight;
        const last = [...shell.children].at(-1)!;
        const overlap = last.getBoundingClientRect().bottom - foot.getBoundingClientRect().top;
        return { footHeight, reserved, scrollable, overlap };
      });

      expect(measured, "the footer or the page shell was not found").not.toBeNull();
      expect(measured!.footHeight).toBeGreaterThan(0);
      expect(
        measured!.reserved,
        `reserves ${measured!.reserved}px for a ${measured!.footHeight}px footer`,
      ).toBeGreaterThanOrEqual(measured!.footHeight);
      if (measured!.scrollable) {
        expect(measured!.overlap, "the page's last element is under the fixed footer").toBeLessThanOrEqual(0);
      }
    });
  }
});
