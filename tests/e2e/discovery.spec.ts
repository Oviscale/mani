import { expect, test } from "@playwright/test";

test.describe("public discovery", () => {
  test("home exposes an accessible graph/list switch", async ({ page }) => {
    await page.goto("/explore");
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
    await page.goto("/explore");
    await expect(page.locator('[data-renderer="sigma-graphology"]')).toBeVisible();
    const graph = page.locator('[data-renderer="sigma-graphology"]');
    for (const [label, value] of [["Atlas", "atlas"], ["Constellation", "constellation"], ["Timeline", "timeline"]] as const) {
      await page.getByRole("button", { name: label, exact: true }).click();
      await expect(graph).toHaveAttribute("data-graph-view", value);
      await expect(page.getByRole("button", { name: label, exact: true })).toHaveAttribute("aria-pressed", "true");
    }
  });

  test("selected nodes expose a permanent entry and evidence state", async ({ page }) => {
    await page.goto("/explore");
    await page.getByRole("button", { name: "List", exact: true }).click();
    await page.getByRole("button", { name: /Alan Turing person/ }).click();
    const panel = page.getByRole("complementary");
    await expect(panel.getByRole("link", { name: "Open entry" })).toHaveAttribute("href", "/node/alan-turing");
    // Alan Turing is hydrated with a cited reference, so the panel exposes the
    // "Evidenced" state. The point of the test is that the evidence chip renders.
    await expect(panel.getByText("Evidenced", { exact: true })).toBeVisible();
  });

  test("a hydrated entry with no reviewed image shows the honest empty media state", async ({ page }) => {
    // This entry is hydrated (summary, references, provenance) but has no reviewed
    // image, so the hero shows the explicit "No image yet" state and renders no <img>.
    await page.goto("/node/1981-moss-side-riot");
    await expect(page.getByRole("heading", { name: "Provenance" })).toBeVisible();
    // The generated card is decoration: visible, but never announced as an image.
    await expect(page.locator(".nd-hero .nd-art")).toHaveAttribute("aria-hidden", "true");
    await expect(page.getByText("Generated graphic, not a photograph")).toBeVisible();
    await expect(page.getByText("No image yet")).toBeVisible();
    await expect(page.locator("img")).toHaveCount(0);
    // The site header's brandmark is an inline <svg>, so this count still means
    // "the hero rendered no photograph", not "the shell is missing".
    await expect(page.locator("header .oa-logo")).toBeVisible();
  });

  test("public pages send baseline security headers", async ({ request }) => {
    const response = await request.get("/");
    expect(response.ok()).toBeTruthy();
    expect(response.headers()["x-content-type-options"]).toBe("nosniff");
    expect(response.headers()["x-frame-options"]).toBe("DENY");
  });

  test("landing page exposes product, profile, and contribution journeys", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: /Everything that makes Manchester, Manchester/i })).toBeVisible();
    await expect(page.getByRole("link", { name: "Explore the graph" })).toHaveAttribute("href", "/explore");
    await page.getByRole("link", { name: "Profile" }).click();
    await expect(page).toHaveURL(/\/profile$/);
    await expect(page.getByRole("heading", { name: /A place for your contributions/i })).toBeVisible();
    await page.getByRole("link", { name: "Sign in to continue" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText("Authentication is not connected in this release.")).toBeVisible();
  });

  test("node pages expose citation and provenance sections", async ({ page }) => {
    await page.goto("/node/alan-turing");
    await expect(page.getByRole("heading", { name: "Evidence and provenance" })).toBeVisible();
    await expect(page.getByText("Source format")).toBeVisible();
    await expect(page.getByText("Archive record")).toBeVisible();
    await expect(page.getByText("Attribution", { exact: true })).toBeVisible();
    await expect(page.getByText("Follow the evidence trail through the published graph.")).toBeVisible();
  });

  test("the node breadcrumb category link navigates back to the category listing", async ({ page }) => {
    await page.goto("/node/manchester");
    const crumb = page.locator(".nd-crumbs a").nth(1);
    await expect(crumb).toHaveText("Why You Love Manchester");
    await expect(crumb).toHaveAttribute("href", /^\/category\//);
    await crumb.click();
    await expect(page).toHaveURL(/\/category\//);
    await expect(page.getByRole("heading", { name: "Why You Love Manchester" })).toBeVisible();
  });
});
