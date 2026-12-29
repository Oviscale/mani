import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SITE_NAME, publicUrl } from "@/lib/site";

/**
 * Every HTML route must preview as ITSELF when the link is pasted somewhere.
 *
 * Three separate defects sat behind that sentence:
 *
 *  1. og:url and og:title were the homepage's on six route families, because
 *     the root layout declares them and nothing overrode them.
 *  2. Giving a page its own `openGraph` REPLACES the layout's object rather than
 *     merging into it, so the first fix silently dropped `og:site_name` from
 *     those six. Measured at the wire: production carried
 *     og:site_name="Manchester Mark Two" on /login, the local build carried none.
 *  3. twitter:title stayed "Manchester Mark Two" on every route including
 *     /node/*, so the X preview named the site and not the page. og: and
 *     twitter: are separate tags and fixing one does not fix the other.
 *
 * The route list is READ FROM DISK, not hand-written: a list typed here cannot
 * cover a page.tsx added tomorrow, and that is exactly how six routes came to be
 * uncovered in the first place.
 */
function routePages(dir: string, prefix = ""): { file: string; route: string }[] {
  const out: { file: string; route: string }[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "api" || name.startsWith("_")) continue;
      out.push(...routePages(full, `${prefix}/${name}`));
    } else if (name === "page.tsx") {
      out.push({ file: full.replace(/\\/g, "/"), route: prefix === "" ? "/" : prefix });
    }
  }
  return out;
}

const PAGES = routePages("src/app");

// The homepage is the one route whose correct og:url and og:title ARE the
// layout's, so it does not need its own.
const STATIC_PAGES = PAGES.filter((p) => p.route !== "/" && !p.route.includes("["));
const DYNAMIC_PAGES = PAGES.filter((p) => p.route.includes("["));

type Social = { url?: unknown; title?: unknown; siteName?: unknown };

describe("every HTML route previews as itself when shared", () => {
  it("found the routes on disk, and the homepage among them", () => {
    expect(PAGES.map((p) => p.route)).toContain("/");
    expect(STATIC_PAGES.length).toBeGreaterThanOrEqual(5);
    expect(DYNAMIC_PAGES.length).toBeGreaterThanOrEqual(2);
  });

  for (const { file, route } of STATIC_PAGES) {
    it(`${route} names itself, its site and its X title`, async () => {
      const mod = (await import(`@/${file.replace("src/", "").replace(/\.tsx$/, "")}`)) as {
        metadata?: { title?: unknown; openGraph?: Social; twitter?: { title?: unknown } };
      };
      const og = mod.metadata?.openGraph;
      expect(og?.url, `${file} has no og:url of its own`).toBe(publicUrl(route));
      expect(og?.title, `${file} has no og:title of its own`).toBe(mod.metadata?.title);
      // Not inherited: a page-level openGraph replaces the layout's whole object.
      expect(og?.siteName, `${file} dropped og:site_name`).toBe(SITE_NAME);
      expect(mod.metadata?.twitter?.title, `${file} shows the site name on X, not the page`).toBe(mod.metadata?.title);
    });
  }

  it("a dynamic route builds the same three fields from its own data", async () => {
    const mod = await import("@/app/category/[slug]/page");
    const meta = await mod.generateMetadata({
      params: Promise.resolve({ slug: "books" }),
      searchParams: Promise.resolve({}),
    });
    const og = meta.openGraph as Social | undefined;
    expect(og?.url).toBe(publicUrl("/category/books"));
    expect(og?.title).toBe(meta.title);
    expect(og?.siteName).toBe(SITE_NAME);
    expect((meta.twitter as { title?: unknown } | undefined)?.title).toBe(meta.title);
  });

  it("CONTROL no route's own title is merely the site name", async () => {
    // `og.title === metadata.title` is satisfied when BOTH are undefined, and it
    // is satisfied by a page that just repeats the site name. Both would leave
    // the preview saying nothing about the page, so the title is checked against
    // live source here rather than against itself.
    for (const { file, route } of STATIC_PAGES) {
      const mod = (await import(`@/${file.replace("src/", "").replace(/\.tsx$/, "")}`)) as {
        metadata?: { title?: unknown };
      };
      const title = mod.metadata?.title;
      expect(typeof title, `${route} has no title at all`).toBe("string");
      expect(String(title), `${route} titles itself with the site name`).not.toBe(SITE_NAME);
      expect(String(title).length).toBeGreaterThan(2);
    }
  });
});
