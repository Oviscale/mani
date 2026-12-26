import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

const home = readFileSync("src/app/page.tsx", "utf8");
const layout = readFileSync("src/app/layout.tsx", "utf8");
const hero = readFileSync("src/app/_components/LandingHero.tsx", "utf8");

describe("the application shell", () => {
  it("renders the header and footer from the root layout", () => {
    expect(layout).toContain("<SiteHeader />");
    expect(layout).toContain("<SiteFooter />");
  });

  it("no longer defines a header inside the homepage", () => {
    // The header was inline here, so it existed on one route only.
    expect(home).not.toContain('<header className="oa-brand"');
    expect(home).not.toContain('<footer className="oa-foot"');
  });

  it("gives the skip link a target that exists in the layout", () => {
    const target = layout.match(/href="#([\w-]+)">Skip to content/)?.[1];
    expect(target).toBeDefined();
    expect(layout).toContain(`id="${target}"`);
  });
});

describe("the homepage ships no graph", () => {
  it("does not import the graph component or the graph repository", () => {
    // /  called fetchGraph(5000) and rendered sigma for every first-time
    // visitor, purely so the hero could read two array lengths.
    const imports = home.split("\n").filter((line) => line.startsWith("import "));
    expect(imports.join("\n")).not.toContain("NodeAscentGraph");
    expect(imports.join("\n")).not.toContain("graph-repo");
    // Nothing may call it either, comments aside.
    expect(home).not.toMatch(/(?<!\/\/ [^\n]*)\bawait fetchGraph\(/);
  });

  it("CONTROL the import check can fail", () => {
    const fake = 'import NodeAscentGraph from "./_components/NodeAscentGraph";';
    const imports = fake.split("\n").filter((line) => line.startsWith("import "));
    expect(imports.join("\n")).toContain("NodeAscentGraph");
  });

  it("counts entries with a query instead of fetching every row", () => {
    expect(home).toContain("select count(*) from entities");
  });

  it("sends the primary call to action to the graph route", () => {
    // It pointed at #graph-main, which was the <main> containing #landing, so
    // the button scrolled to roughly where the reader already was.
    expect(hero).toContain('href="/explore"');
    expect(hero).not.toContain('href="#graph-main"');
  });
});

describe("the routes that returned 404 in production", () => {
  it.each(["explore", "contribute"])("/%s has a page", (segment) => {
    expect(existsSync(`src/app/${segment}/page.tsx`)).toBe(true);
  });

  it("serves the graph from /explore", () => {
    expect(readFileSync("src/app/explore/page.tsx", "utf8")).toContain("NodeAscentGraph");
  });

  it("server-renders the contribute guidance so it reads without JavaScript", () => {
    const contribute = readFileSync("src/app/contribute/page.tsx", "utf8");
    expect(contribute).not.toContain('"use client"');
    expect(contribute).toContain("What counts as a source");
  });

  it("CONTROL the contribute page states the mirror rule, not an independence rule", () => {
    const contribute = readFileSync("src/app/contribute/page.tsx", "utf8");
    expect(contribute).toContain("republishes");
    expect(contribute.toLowerCase()).not.toContain("independent source");
  });
});
