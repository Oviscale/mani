import { expect, test } from "@playwright/test";

// Regression guard for the "slow load" defeat (2026-12-07): Wikimedia rejects
// non-standard thumbnail widths with HTTP 400, so CommonsImage would fall back to the
// full multi-megapixel original on every card. commonsThumb now snaps every requested
// width to an allowed $wgThumbnailSteps bucket. This asserts the landing page actually
// serves bucketed /thumb/ URLs (not full originals), so the regression cannot return
// unnoticed.
const ALLOWED = new Set([20, 40, 60, 120, 250, 330, 500, 960, 1280, 1920, 3840]);

test("landing Commons images serve bucketed thumbnails, never full originals", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");

  const srcs = await page.evaluate(() =>
    Array.from(document.querySelectorAll("img"))
      .map((i) => i.currentSrc || i.src)
      .filter((s) => s.includes("upload.wikimedia.org")),
  );

  expect(srcs.length).toBeGreaterThan(0);
  for (const src of srcs) {
    // Must be a thumbnail URL, not a canonical /commons/<a>/<ab>/File original.
    expect(src, `expected a /thumb/ URL, got ${src}`).toContain("/thumb/");
    const m = /\/(\d+)px-/.exec(src);
    expect(m, `no width descriptor in ${src}`).not.toBeNull();
    const width = Number(m![1]);
    expect(ALLOWED.has(width), `width ${width} is not an allowed Commons bucket (${src})`).toBe(true);
  }
});
