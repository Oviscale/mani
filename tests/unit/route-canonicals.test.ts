import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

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
