import { expect, test } from "@playwright/test";

for (const viewport of [
  { width: 390, height: 844 },
  { width: 768, height: 900 },
  { width: 1440, height: 900 },
]) {
  test(`has no horizontal overflow at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByRole("contentinfo")).toBeVisible();
  });
}

test("supports keyboard list navigation and named landmarks", async ({ page }) => {
  await page.goto("/explore");

  await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeVisible();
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
