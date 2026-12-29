import { describe, expect, it } from "vitest";

// WCAG 2.5.3 Label in Name (level A). axe-core 4 reported
// label-content-name-mismatch (serious) on .oa-brandmark on every route of
// production at c0937ad: the link shows the word "Oviscale" but its aria-label
// was "Manchester, an open knowledge graph: home", so a voice-control user who
// says "click Oviscale" activates nothing.
function brandmark(html: string): { name: string; visible: string } {
  const link = /<a[^>]*class="oa-brandmark"[^>]*>([\s\S]*?)<\/a>/.exec(html);
  if (!link) throw new Error("brandmark link not rendered");
  const name = /aria-label="([^"]*)"/.exec(link[0])?.[1] ?? "";
  const visible = (link[1] ?? "").replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, "").trim();
  return { name, visible };
}

describe("site header brandmark", () => {
  it("includes its visible text in its accessible name", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { SiteHeader } = await import("@/app/_components/SiteHeader");
    const { name, visible } = brandmark(renderToStaticMarkup(SiteHeader()));
    expect(visible).toBe("Oviscale");
    expect(name.toLowerCase()).toContain("oviscale");
    // Best practice for 2.5.3: the visible words come first.
    expect(name.toLowerCase().startsWith("oviscale")).toBe(true);
    expect(name.toLowerCase()).toContain("home");
  });

  it("still points at the homepage", async () => {
    // The accessible name says "home". Emptying the href leaves the name saying
    // so while the link goes nowhere, and the name check above cannot see it.
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { SiteHeader } = await import("@/app/_components/SiteHeader");
    const link = /<a[^>]*class="oa-brandmark"[^>]*>/.exec(renderToStaticMarkup(SiteHeader()))?.[0] ?? "";
    expect(/href="([^"]*)"/.exec(link)?.[1]).toBe("/");
  });

  it("CONTROL the extractor rejects the label production shipped", () => {
    const shipped = '<a class="oa-brandmark" aria-label="Manchester, an open knowledge graph: home" href="/"><svg></svg><span class="oa-wm"><b>O</b>viscale</span></a>';
    const { name, visible } = brandmark(shipped);
    expect(visible).toBe("Oviscale");
    expect(name.toLowerCase()).not.toContain("oviscale");
  });
});
