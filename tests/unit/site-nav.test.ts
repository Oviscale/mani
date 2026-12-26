import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PRIMARY_NAV } from "@/lib/site-nav";

/** The file Next.js needs for a route to exist at all. */
function routeFileFor(href: string): string {
  const segment = href === "/" ? "" : href.replace(/^\//, "");
  return segment === "" ? "src/app/page.tsx" : `src/app/${segment}/page.tsx`;
}

describe("primary navigation", () => {
  it("points every link at a route that exists", () => {
    const missing = PRIMARY_NAV.filter((item) => !existsSync(routeFileFor(item.href)));
    expect(missing.map((m) => m.href)).toEqual([]);
  });

  it("uses routes, not in-page anchors", () => {
    // About -> #landing and Explore -> #graph-main both scrolled to the same
    // element, and neither worked anywhere but the homepage.
    for (const item of PRIMARY_NAV) expect(item.href.startsWith("/")).toBe(true);
  });

  it("gives every link a distinct destination", () => {
    expect(new Set(PRIMARY_NAV.map((i) => i.href)).size).toBe(PRIMARY_NAV.length);
  });

  it("CONTROL a route that does not exist is detected", () => {
    expect(existsSync(routeFileFor("/not-a-real-route"))).toBe(false);
  });

  it("CONTROL the routes that 404ed in production are the ones being added", () => {
    // /explore, /graph, /about and /contribute all returned 404 while being
    // advertised in the nav or the copy.
    const hrefs = PRIMARY_NAV.map((i) => i.href);
    expect(hrefs).toContain("/explore");
    expect(hrefs).toContain("/contribute");
  });

  it("renders every declared link in the shared header", async () => {
    // Asserting the source merely mentions PRIMARY_NAV is not enough: replacing
    // the map with an empty array left the import in place and the test passed
    // while the header rendered no links at all. Render it instead.
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { SiteHeader } = await import("@/app/_components/SiteHeader");
    const html = renderToStaticMarkup(SiteHeader());
    for (const item of PRIMARY_NAV) {
      expect(html).toContain(`href="${item.href}"`);
      expect(html).toContain(item.label);
    }
  });

  it("uses no in-page anchors in the shared header", () => {
    const header = readFileSync("src/app/_components/SiteHeader.tsx", "utf8");
    expect(header).not.toMatch(/href="#/);
    expect(header).toContain("next/link");
  });
});
