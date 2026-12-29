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
    it(`${path} does not inherit the homepage canonical`, () => {
      const source = readFileSync(file, "utf8");
      const declared = /alternates:\s*\{\s*canonical:\s*"([^"]+)"/.exec(source)?.[1];
      expect(declared).toBe(path);
    });
  }

  it("/search has a title of its own", () => {
    expect(readFileSync("src/app/search/page.tsx", "utf8")).toMatch(/title:\s*"Search"/);
  });

  it("CONTROL the layout is where the inherited homepage canonical comes from", () => {
    expect(readFileSync("src/app/layout.tsx", "utf8")).toMatch(/alternates:\s*\{\s*canonical:\s*"\/"/);
  });
});
