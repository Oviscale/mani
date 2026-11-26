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

  test("public pages send baseline security headers", async ({ request }) => {
    const response = await request.get("/");
    expect(response.ok()).toBeTruthy();
    expect(response.headers()["x-content-type-options"]).toBe("nosniff");
    expect(response.headers()["x-frame-options"]).toBe("DENY");
  });
});
