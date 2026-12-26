import { expect, test } from "@playwright/test";

// Read-only production smoke. Never POSTs or creates submissions.
test.describe("production smoke", () => {
  test("home renders the footer and the sigma graph canvas", async ({ page }) => {
    const response = await page.goto("/explore");
    expect(response?.status()).toBe(200);
    await expect(page.locator(".oa-foot")).toBeVisible();
    await expect(page.locator(".oa-foot")).toContainText("things");
    await expect(page.locator('[data-renderer="sigma-graphology"]')).toBeVisible();
  });

  test("graph presentation modes Atlas, Constellation and Living Map each apply", async ({ page }) => {
    await page.goto("/explore");
    const graph = page.locator('[data-renderer="sigma-graphology"]');
    for (const [label, value] of [["Atlas", "atlas"], ["Constellation", "constellation"], ["Timeline", "timeline"]] as const) {
      await page.getByRole("button", { name: label, exact: true }).click();
      await expect(graph).toHaveAttribute("data-graph-view", value);
    }
  });

  test("manchester entry loads with an h1 and an unbroken hero image", async ({ page }) => {
    await page.goto("/node/manchester");
    await expect(page.locator("h1").first()).toBeVisible();
    const hero = page.locator(".nd-hero img");
    await expect(hero).toHaveCount(1);
    await expect.poll(() => hero.evaluate((img: HTMLImageElement) => (img.complete ? img.naturalWidth : 0))).toBeGreaterThan(0);
  });

  test("entry without a reviewed image shows the honest empty state and no hero img", async ({ page }) => {
    await page.goto("/node/1981-moss-side-riot");
    await expect(page.getByText("No image yet")).toBeVisible();
    await expect(page.locator(".nd-hero img")).toHaveCount(0);
    await expect(page.locator(".nd-hero--empty")).toBeVisible();
  });

  test("required routes do not 404", async ({ page }) => {
    for (const path of ["/node/manchester", "/search"]) {
      const response = await page.goto(path);
      expect(response?.status(), `${path} status`).toBe(200);
    }
  });

  test("a 404 route renders the custom not-found page with no CSP violation", async ({ page }) => {
    const cspErrors: string[] = [];
    page.on("console", (msg) => {
      const t = msg.text();
      if (msg.type() === "error" && /content security policy|inline style/i.test(t)) cspErrors.push(t);
    });
    const response = await page.goto("/node/does-not-exist-404-smoke");
    expect(response?.status()).toBe(404);
    await expect(page.locator(".nf-card")).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(cspErrors, `CSP errors on 404:\n${cspErrors.join("\n")}`).toEqual([]);
  });

  test("homepage load has no console errors (CSP or failed resource)", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.goto("/explore");
    await expect(page.locator('[data-renderer="sigma-graphology"]')).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(errors, `console errors:\n${errors.join("\n")}`).toEqual([]);
  });
});
