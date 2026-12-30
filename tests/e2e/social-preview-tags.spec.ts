import { expect, test } from "@playwright/test";

/**
 * The RENDERED tags, not the exported metadata object.
 *
 * tests/unit/route-social-preview.test.ts reads `metadata` and
 * `generateMetadata` and can pass while the HTML is wrong - Next resolves and
 * merges those objects, and a page-level `openGraph` replaces the layout's
 * rather than merging into it. Only the response settles it.
 *
 * It also guards the measurement itself. While this fix was being verified, a
 * `next start` from an earlier build was still bound to port 3000: `pkill -f
 * "next start"` had not matched it, because the process is plain `node`. Four
 * consecutive "rebuild and curl" rounds read that stale server and reported
 * og:site_name and twitter:title as broken when the build was correct. A check
 * that runs inside the harness cannot be pointed at yesterday's server.
 */
const ROUTES: readonly (readonly [route: string, title: string])[] = [
  ["/explore", "Explore the graph"],
  ["/search?q=Manchester", "Search"],
  ["/contribute", "Add an entry"],
  ["/login", "Sign in"],
  ["/profile", "Profile"],
  ["/category/books", "Books"],
  ["/node/manchester-ship-canal", "Manchester Ship Canal"],
  ["/what-we-believe", "What we believe"],
  ["/who-we-are", "Who we are"],
  ["/governance", "Governance"],
  ["/learn", "Learn"],
  ["/data-and-licences", "Data & licences"],
  ["/contact", "Contact"],
];

// The attribute text is HTML, so "Data & licences" is serialised as
// "Data &amp; licences". Comparing the raw attribute reported a correct og:title
// as broken; what a crawler reads is the parsed value, so parse it.
const unescape = (value: string): string =>
  value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, "&");

const content = (html: string, attr: "property" | "name", key: string): string | null => {
  const raw = new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`).exec(html)?.[1];
  return raw === undefined ? null : unescape(raw);
};

for (const [route, title] of ROUTES) {
  test(`${route} previews as itself`, async ({ page }) => {
    const response = await page.goto(route);
    expect(response?.status(), route).toBe(200);
    const html = await page.content();

    const path = route.split("?")[0] ?? route;
    expect(content(html, "property", "og:url"), `${route} og:url`).toBe(`https://mani.oviscale.com${path}`);
    expect(content(html, "property", "og:title"), `${route} og:title`).toBe(title);
    // Lost when a page declares its own openGraph and does not restate it.
    expect(content(html, "property", "og:site_name"), `${route} og:site_name`).toBe("Manchester Mark Two");
    // A separate tag set: fixing og: does not fix this one.
    expect(content(html, "name", "twitter:title"), `${route} twitter:title`).toBe(title);
  });
}

test("CONTROL the homepage previews as the site, which is correct for it", async ({ page }) => {
  // The one route whose og:url and og:title SHOULD be the site's. Without this
  // row the checks above would be satisfied by a build that put the homepage's
  // values everywhere, which is the defect they exist to catch.
  await page.goto("/");
  const html = await page.content();
  expect(content(html, "property", "og:url")).toBe("https://mani.oviscale.com");
  expect(content(html, "property", "og:title")).toContain("Manchester Mark Two");
  expect(content(html, "property", "og:site_name")).toBe("Manchester Mark Two");
});

test("CONTROL the tag reader returns null for a tag that is absent", async ({ page }) => {
  // Every assertion above compares against a string, so a reader that always
  // returned null would fail rather than pass - but a reader that returned the
  // WRONG tag would not. This pins both directions.
  await page.goto("/");
  const html = await page.content();
  expect(content(html, "property", "og:not-a-real-tag")).toBeNull();
  expect(content(html, "name", "og:site_name"), "og: tags use property, not name").toBeNull();
});
