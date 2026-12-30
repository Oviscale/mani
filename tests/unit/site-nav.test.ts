import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACCOUNT_NAV, PRIMARY_NAV } from "@/lib/site-nav";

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

  it("is the eight items the SPECIFICATION fixes, read from the specification", () => {
    // Derived, not re-typed. Section 11 and GOVERNANCE.md both state the nav as a
    // single dot-separated line; this reads that line and compares. Re-typing the
    // eight here would prove only that two copies of my own typing agree.
    const spec = readFileSync("spec/SPECIFICATION.md", "utf8");
    const line = /Eight-item site nav: ([^.]+)\./.exec(spec.replace(/\n/g, " ").replace(/\s+/g, " "));
    expect(line).not.toBeNull();
    const fromSpec = String(line?.[1]).split("·").map((s) => s.trim());
    expect(fromSpec).toHaveLength(8);
    expect(PRIMARY_NAV.map((i) => i.label)).toEqual(fromSpec);
  });

  it("states the same eight in the governance document", () => {
    const gov = readFileSync("GOVERNANCE.md", "utf8").replace(/\n/g, " ").replace(/\*\*/g, "");
    for (const item of PRIMARY_NAV) expect(gov).toContain(item.label);
  });

  it("keeps the account link out of the eight", () => {
    // /profile is a real route and has to be reachable, but it is not one of the
    // eight. Putting it in PRIMARY_NAV would make the nav nine items.
    expect(PRIMARY_NAV.map((i) => i.href)).not.toContain("/profile");
    expect(ACCOUNT_NAV.map((i) => i.href)).toEqual(["/profile"]);
    expect(existsSync(routeFileFor("/profile"))).toBe(true);
  });

  it("renders every declared link in the shared header", async () => {
    // Asserting the source merely mentions PRIMARY_NAV is not enough: replacing
    // the map with an empty array left the import in place and the test passed
    // while the header rendered no links at all. Render it instead.
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { SiteHeader } = await import("@/app/_components/SiteHeader");
    const html = renderToStaticMarkup(SiteHeader());
    for (const item of [...PRIMARY_NAV, ...ACCOUNT_NAV]) {
      expect(html).toContain(`href="${item.href}"`);
      // React escapes the ampersand in "Data & licences", so compare against the
      // markup's own spelling rather than the source string.
      expect(html).toContain(item.label.replace(/&/g, "&amp;"));
    }
    // Two navs on one page need distinguishable accessible names, or a screen
    // reader announces "navigation" twice with no way to tell them apart.
    expect(html).toContain('aria-label="Primary navigation"');
    expect(html).toContain('aria-label="Account"');
  });

  it("discloses the primary nav with <details>, so it opens without JavaScript", async () => {
    // Load-bearing, not cosmetic. Below 1280px the eight labels do not fit the
    // bar - inline they wrapped it to 219px tall at 320px, un-wrapped four were
    // off-screen on a position: fixed element that cannot be scrolled to - so the
    // nav is a disclosure. A static route here ships no inline script, because a
    // CSP nonce blocks it, so a scripted menu would never open: swap <details>
    // for a <button> and every phone loses the whole governance half of the site.
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { SiteHeader } = await import("@/app/_components/SiteHeader");
    const html = renderToStaticMarkup(SiteHeader());

    const disclosure = /<details class="oa-navmenu"><summary class="oa-navmenu-toggle">([^<]+)<\/summary><nav class="oa-nav" aria-label="Primary navigation">/
      .exec(html);
    expect(disclosure, `header markup did not open the disclosure: ${html.slice(0, 400)}`).not.toBeNull();
    expect(disclosure?.[1]).toBe("Menu");

    // No script of any kind in the header, and no handler attribute the panel
    // could come to depend on.
    const header = readFileSync("src/app/_components/SiteHeader.tsx", "utf8");
    expect(header).not.toMatch(/\bon[A-Z]\w+=/);
    expect(header).not.toContain("use client");
  });

  it("uses no in-page anchors in the shared header", () => {
    const header = readFileSync("src/app/_components/SiteHeader.tsx", "utf8");
    expect(header).not.toMatch(/href="#/);
    expect(header).toContain("next/link");
  });
});
