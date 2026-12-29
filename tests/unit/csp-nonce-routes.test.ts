import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every HTML route must execute its own JavaScript.
 *
 * src/proxy.ts mints a per-request nonce and puts it in
 * `script-src 'self' 'nonce-...' 'strict-dynamic'`. A statically prerendered
 * route is built once, before any request, so no nonce is baked into its script
 * tags — and the header still carries one. The browser then blocks every chunk.
 * Comparing / with /explore in production showed it exactly: the 200 carried
 * matching nonces in its script tags and the 404 carried none.
 *
 * Marking the four known routes dynamic fixes today and fails open for the
 * fifth route anyone adds. This test is the part that does not fail open.
 */

/** Routes that render HTML but ship no script of their own. */
const SCRIPT_FREE = new Set<string>([]);

/** Non-HTML route handlers: a nonce is meaningless for these. */
const NON_HTML = new Set(["icon.svg", "robots.txt", "llms.txt", "sitemap.xml", "api"]);

function htmlRoutes(dir = "src/app", prefix = ""): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith("_") || NON_HTML.has(entry.name)) continue;
    const here = join(dir, entry.name);
    const route = `${prefix}/${entry.name}`;
    if (existsSync(join(here, "page.tsx"))) found.push(route);
    found.push(...htmlRoutes(here, route));
  }
  return found;
}

function pageFor(route: string): string {
  return route === "/" ? "src/app/page.tsx" : `src/app${route}/page.tsx`;
}

function isDynamic(file: string): boolean {
  const source = readFileSync(file, "utf8");
  return /export const dynamic\s*=\s*"(force-dynamic|force-static)"/.test(source) || /export const revalidate\s*=/.test(source);
}

const ROUTES = ["/", ...htmlRoutes()];

describe("CSP nonce reaches every HTML route", () => {
  it("finds the routes, so this test is not passing by reading nothing", () => {
    expect(ROUTES.length).toBeGreaterThan(5);
    expect(ROUTES).toContain("/login");
    expect(ROUTES).toContain("/profile");
    expect(ROUTES).toContain("/contribute");
    expect(ROUTES).toContain("/explore");
  });

  it("declares a rendering mode on every script-bearing HTML route", () => {
    const silent = ROUTES.filter((route) => !SCRIPT_FREE.has(route) && !isDynamic(pageFor(route)));
    expect(silent).toEqual([]);
  });

  it("gives the 404 page a rendering mode too", () => {
    // /_not-found served scripts with no nonce while the header carried one, so
    // every chunk on a missing route was blocked.
    expect(existsSync("src/app/not-found.tsx")).toBe(true);
    expect(isDynamic("src/app/not-found.tsx")).toBe(true);
  });

  it("CONTROL a route with no rendering mode is detected", () => {
    // Proves the check above can fail, by running `isDynamic` ITSELF over files
    // on disk rather than re-typing its regex. The re-typed version was
    // `/export const dynamic\s*=/`, which is LOOSER than isDynamic - it accepts
    // any value, where isDynamic requires force-dynamic or force-static - so the
    // control could have passed while the real rule was broken.
    const dir = mkdtempSync(join(tmpdir(), "mani-csp-control-"));
    try {
      const bare = join(dir, "bare.tsx");
      const valued = join(dir, "valued.tsx");
      const wrongValue = join(dir, "wrong.tsx");
      writeFileSync(bare, "export default function X() { return null; }\n");
      writeFileSync(valued, 'export const dynamic = "force-dynamic";\nexport default function X() { return null; }\n');
      writeFileSync(wrongValue, 'export const dynamic = "auto";\nexport default function X() { return null; }\n');
      expect(isDynamic(bare), "a route with no rendering mode read as dynamic").toBe(false);
      expect(isDynamic(valued), "a route with force-dynamic did not read as dynamic").toBe(true);
      expect(isDynamic(wrongValue), "a rendering mode that does not pin rendering read as dynamic").toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps the nonce in the script-src directive", () => {
    const headers = readFileSync("src/lib/http/security-headers.ts", "utf8");
    expect(headers).toContain("'nonce-${nonce}' 'strict-dynamic'");
    expect(headers).not.toContain("'unsafe-inline' 'strict-dynamic'");
  });
});

describe("the 404 does not claim to be another page", () => {
  it("does not inherit the site-wide canonical", () => {
    // layout.tsx sets alternates: { canonical: "/" } for the whole site, so a
    // 404 told crawlers it was canonically the homepage.
    const notFound = readFileSync("src/app/not-found.tsx", "utf8");
    expect(notFound).toMatch(/alternates:\s*\{\s*canonical:\s*null/);
  });

  it("stays out of the index", () => {
    const notFound = readFileSync("src/app/not-found.tsx", "utf8");
    expect(notFound).toContain("index: false");
  });
});
