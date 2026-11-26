import { expect, test } from "@playwright/test";

test.describe("public discovery", () => {
  test("home exposes an accessible graph/list switch", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Manchester, as one knowledge graph/i })).toBeAttached();
    await expect(page.getByRole("button", { name: "Graph", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "List", exact: true })).toBeVisible();

    await page.getByRole("button", { name: "List", exact: true }).click();
    const list = page.getByRole("region", { name: "Manchester knowledge graph list" });
    await expect(list).toBeVisible();
    await expect(list.getByRole("heading", { name: /Manchester, as one knowledge graph/i })).toBeVisible();
  });

  test("search is a crawlable, keyboard-usable route", async ({ page }) => {
    await page.goto("/search?q=Manchester");
    await expect(page.getByRole("heading", { name: "Search Manchester" })).toBeVisible();
    await expect(page.getByLabel("Search the published graph")).toHaveValue("Manchester");
    await expect(page.getByRole("button", { name: "Search", exact: true })).toBeVisible();
  });

  test("graph presentation modes use the real renderer and distinct layouts", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator('[data-renderer="sigma-graphology"]')).toBeVisible();
    const graph = page.locator('[data-renderer="sigma-graphology"]');
    for (const [label, value] of [["Atlas", "atlas"], ["Constellation", "constellation"], ["Living Map", "living-map"]] as const) {
      await page.getByRole("button", { name: label, exact: true }).click();
      await expect(graph).toHaveAttribute("data-graph-view", value);
      await expect(page.getByRole("button", { name: label, exact: true })).toHaveAttribute("aria-pressed", "true");
    }
  });

  test("selected nodes expose a permanent entry and evidence state", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "List", exact: true }).click();
    await page.getByRole("button", { name: /Alan Turing person/ }).click();
    const panel = page.getByRole("complementary");
    await expect(panel.getByRole("link", { name: "Open entry" })).toHaveAttribute("href", "/node/alan-turing");
    await expect(panel.getByText("Evidence unavailable")).toBeVisible();
  });

  test("media entries state reviewed media availability", async ({ page }) => {
    await page.goto("/node/photograph-no-1001");
    await expect(page.getByRole("heading", { name: "Evidence and provenance" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Media" })).toBeVisible();
    await expect(page.getByText(/Media unavailable until it has reviewed rights/i)).toBeVisible();
    await expect(page.locator("img")).toHaveCount(0);
  });

  test("public pages send baseline security headers", async ({ request }) => {
    const response = await request.get("/");
    expect(response.ok()).toBeTruthy();
    expect(response.headers()["x-content-type-options"]).toBe("nosniff");
    expect(response.headers()["x-frame-options"]).toBe("DENY");
  });
});
