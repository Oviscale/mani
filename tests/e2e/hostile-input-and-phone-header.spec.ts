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
  //
  // The nav has since grown to the eight items the specification fixes and became
  // a <details> disclosure, so the links are opened before they are measured.
  // Measuring them closed would be vacuous: a display: none link reports a zero
  // rect, which is inside every viewport and passes every bound below.
  const EXPECTED = [
    "Oviscale",
    "Explore", "Contribute", "What we believe", "Who we are",
    "Governance", "Learn", "Data & licences", "Contact",
    "Profile",
  ];

  for (const width of [320, 360, 390]) {
    test(`every header link is wholly inside a ${width}px viewport`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/login");
      await page.evaluate(() => document.fonts.ready);

      const toggle = page.locator(".oa-navmenu-toggle");
      await expect(toggle, "the Menu button is the only way to the nav at this width").toBeVisible();
      const toggleBox = (await toggle.boundingBox())!;
      expect(toggleBox.height, "Menu button height").toBeGreaterThanOrEqual(24);
      expect(toggleBox.x + toggleBox.width, "Menu button right edge").toBeLessThanOrEqual(width);
      await toggle.click();

      const boxes = await page.locator("header.oa-brand a").evaluateAll((links) =>
        links.map((a) => { const r = a.getBoundingClientRect(); return { text: (a.textContent ?? "").trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; }));
      expect(boxes.map((b) => b.text)).toEqual(EXPECTED);
      for (const box of boxes) {
        expect(box.left, `${box.text} left edge`).toBeGreaterThanOrEqual(0);
        expect(box.right, `${box.text} right edge`).toBeLessThanOrEqual(width);
        // WCAG 2.5.8: the fix must not buy the space by shrinking the targets.
        expect(box.width, `${box.text} width`).toBeGreaterThanOrEqual(24);
        expect(box.height, `${box.text} height`).toBeGreaterThanOrEqual(24);
      }

      // No two links may overlap to make room either. The panel stacks them in a
      // column, so neighbours are no longer side by side and a left-versus-right
      // comparison would pass whatever the layout did: test the rectangles.
      for (let i = 0; i < boxes.length; i += 1) {
        for (let j = i + 1; j < boxes.length; j += 1) {
          const a = boxes[i]!;
          const b = boxes[j]!;
          const overlaps = a.left < b.right - 0.5 && b.left < a.right - 0.5
            && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
          expect(overlaps, `${a.text} overlaps ${b.text}`).toBe(false);
        }
      }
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

// The footer's coverage is measured in tests/e2e/footer-does-not-cover-content.spec.ts,
// across eight routes at six widths. The four padding rows that used to sit here
// asked only whether a shell reserved enough space, at two widths, and passed
// while /, /explore and /contribute all had content underneath the footer.
