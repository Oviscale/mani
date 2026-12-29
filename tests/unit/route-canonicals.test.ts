import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { publicUrl } from "@/lib/site";

// layout.tsx sets alternates: { canonical: "/" } for the whole site. A route
// that does not override it tells crawlers it is a duplicate of the homepage.
// Measured on production at c0937ad: /search, /login and /profile all served
// <link rel="canonical" href="https://mani.oviscale.com/">, and /search also
// served the homepage's <title>.
const OWN_CANONICAL: readonly (readonly [string, string])[] = [
  ["src/app/search/page.tsx", "/search"],
  ["src/app/login/page.tsx", "/login"],
  ["src/app/profile/page.tsx", "/profile"],
  ["src/app/explore/page.tsx", "/explore"],
  ["src/app/contribute/page.tsx", "/contribute"],
];

describe("each public route names itself as canonical", () => {
  for (const [file, path] of OWN_CANONICAL) {
    // The exported object, not the text of the file. Reading the source let a
    // mutation delete the page's own function and still pass, because the
    // regex only ever saw a string in a file it never loaded.
    it(`${path} does not inherit the homepage canonical`, async () => {
      const mod = (await import(`@/${file.replace("src/", "").replace(/\.tsx$/, "")}`)) as {
        metadata?: { title?: unknown; alternates?: { canonical?: unknown } };
        default?: unknown;
      };
      expect(typeof mod.default, `${file} no longer exports a page`).toBe("function");
      expect(mod.metadata?.alternates?.canonical).toBe(path);
    });
  }

  it("each route keeps a title of its own, so none inherits the homepage's", async () => {
    const titles: Record<string, unknown> = {};
    for (const [file] of OWN_CANONICAL) {
      const mod = (await import(`@/${file.replace("src/", "").replace(/\.tsx$/, "")}`)) as { metadata?: { title?: unknown } };
      titles[file] = mod.metadata?.title;
    }
    expect(titles["src/app/search/page.tsx"]).toBe("Search");
    expect(titles["src/app/login/page.tsx"]).toBe("Sign in");
    expect(titles["src/app/profile/page.tsx"]).toBe("Profile");
    for (const [file, title] of Object.entries(titles)) {
      expect(typeof title, `${file} has no title of its own`).toBe("string");
      expect(String(title).length).toBeGreaterThan(2);
    }
  });

  it("CONTROL the layout is where the inherited homepage canonical comes from", () => {
    expect(readFileSync("src/app/layout.tsx", "utf8")).toMatch(/alternates:\s*\{\s*canonical:\s*"\/"/);
  });
});

// A canonical fixes what a crawler indexes; og:url and og:title fix what a
// human sees when the link is pasted into Slack, WhatsApp or LinkedIn. They are
// separate tags and the canonical work did not touch them. Measured on
// production at f45ddbc: /explore, /search, /contribute, /login, /profile and
// every /category/* served
//   <meta property="og:url" content="https://mani.oviscale.com">
//   <meta property="og:title" content="Manchester Mark Two: The Deep Manchester Knowledge Graph">
// so sharing any of them previewed as the homepage. /node/[slug] was already
// correct, which is why a spot check of one route passed.
describe("each public route previews as itself when shared", () => {
  for (const [file, path] of OWN_CANONICAL) {
    it(`${path} carries its own og:url and og:title`, async () => {
      const mod = (await import(`@/${file.replace("src/", "").replace(/\.tsx$/, "")}`)) as {
        metadata?: { title?: unknown; openGraph?: { url?: unknown; title?: unknown } };
      };
      expect(mod.metadata?.openGraph?.url, `${file} inherits the homepage og:url`).toBe(publicUrl(path));
      expect(mod.metadata?.openGraph?.title, `${file} inherits the homepage og:title`).toBe(mod.metadata?.title);
    });
  }

  // The real exported function with its real argument shape, not a cast of the
  // module. An earlier version re-declared generateMetadata's signature here and
  // omitted searchParams, which tsc caught: a hand-written signature in a test
  // is a second source of truth that can drift from the route it pins.
  const categoryMetadata = async (slug: string) => {
    const mod = await import("@/app/category/[slug]/page");
    const meta = await mod.generateMetadata({
      params: Promise.resolve({ slug }),
      searchParams: Promise.resolve({}),
    });
    return { meta, og: meta.openGraph as { url?: unknown; title?: unknown } | undefined };
  };

  it("a category page previews as that category, not as the homepage", async () => {
    const { meta, og } = await categoryMetadata("books");
    expect(og?.url).toBe(publicUrl("/category/books"));
    expect(og?.title).toBe(meta.title);
  });

  it("CONTROL an unknown category still returns metadata and does not fabricate a URL", async () => {
    const { meta, og } = await categoryMetadata("not-a-category");
    expect(meta.title).toBe("Category not found");
    expect(og?.url).toBeUndefined();
  });

  it("CONTROL the homepage og:url in the layout is what the routes were inheriting", () => {
    expect(readFileSync("src/app/layout.tsx", "utf8")).toMatch(/openGraph:\s*\{[\s\S]*?url:\s*PUBLIC_SITE_URL/);
  });
});
