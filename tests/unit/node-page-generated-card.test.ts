// The generated category card: what a node page shows when it has no approved image.
// It must be deterministic, decorative, unmistakably not a photograph, and free of
// anything the CSP nonce would block or that would need JavaScript.

import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { EntityRow } from "@/lib/graph/shape";

const db = vi.hoisted(() => ({ fetchPublishedEntity: vi.fn(), fetchEntityRelations: vi.fn() }));
vi.mock("@/lib/db/content-repo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/content-repo")>()),
  fetchPublishedEntity: db.fetchPublishedEntity,
  fetchEntityRelations: db.fetchEntityRelations,
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));

import NodePage from "@/app/node/[slug]/page";

async function renderNode(over: Partial<EntityRow> = {}): Promise<string> {
  const slug = over.slug ?? "mardy";
  db.fetchPublishedEntity.mockResolvedValue({
    id: 1, slug, label: "Mardy", type: "work", category: "Words & Phrases",
    community: null, content_location: null, temporal_from: null, temporal_to: null,
    source: null, contributor_id: null, recorded_at: "2026-12-01T00:00:00Z", superseded_at: null,
    supersedes: null, origin_tag: "test", status: "published",
    summary: "A lead paragraph comfortably longer than the forty character minimum for a body.",
    references_json: [], hydrated_at: null, ...over,
  } as EntityRow);
  db.fetchEntityRelations.mockResolvedValue([]);
  return renderToStaticMarkup(await NodePage({ params: Promise.resolve({ slug }) }));
}

/** The hero only: from its opening tag to the title overlay that follows it. */
function card(html: string): string {
  const found = /<div class="nd-hero nd-hero--empty">[\s\S]*?(?=<div class="nd-title-over">)/.exec(html);
  expect(found, "no generated card in the page").not.toBeNull();
  return found![0];
}

const IMAGE: Partial<EntityRow> = {
  media_state: "approved",
  media_url: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Example.jpg",
  media_alt: "A reviewed photograph",
};

describe("when the card appears", () => {
  it("renders the card for a node with no image", async () => {
    const html = await renderNode();
    expect(card(html)).toContain("<svg");
    expect(html).not.toContain("<img");
  });

  it("renders no card for a node with an approved image", async () => {
    const html = await renderNode(IMAGE);
    expect(html).toContain("<img");
    expect(html).not.toContain("nd-art");
    expect(html).not.toContain("nd-hero--empty");
  });

  it("renders the card when an image exists but is not approved", async () => {
    const html = await renderNode({ ...IMAGE, media_state: "pending" as EntityRow["media_state"] });
    card(html);
    expect(html).not.toContain("<img");
  });
});

describe("what the card shows", () => {
  it("shows the subject's initial and the category, and says it is not a photograph", async () => {
    const hero = card(await renderNode({ label: "‘mither’" }));
    expect(hero).toContain('<span class="nd-art-initial">M</span>');
    expect(hero).toContain('<span class="nd-art-category">Words &amp; Phrases</span>');
    expect(hero).toContain("<strong>No image yet</strong> · Generated graphic, not a photograph");
  });

  it("takes its colour and motif from the category", async () => {
    expect(card(await renderNode())).toContain('class="nd-art gw-cat-1" data-motif="stripes"');
    expect(card(await renderNode({ category: "Books" }))).toContain('class="nd-art gw-cat-2" data-motif="tiles"');
    expect(card(await renderNode({ category: "Academia" }))).toContain('class="nd-art gw-cat-3" data-motif="chevrons"');
    expect(card(await renderNode({ category: "Research Papers" }))).toContain('class="nd-art gw-cat-4" data-motif="rings"');
  });
});

describe("determinism", () => {
  it("renders byte-identical markup for the same slug", async () => {
    for (const category of ["Words & Phrases", "Books", "Academia", "Research Papers"]) {
      const first = card(await renderNode({ category }));
      expect(card(await renderNode({ category }))).toBe(first);
    }
  });

  it("draws different artwork for two slugs in the same category", async () => {
    // Same label and category, so only the slug can account for a difference.
    const artwork = (html: string) => /<svg[\s\S]*?<\/svg>/.exec(card(html))![0];
    for (const category of ["Words & Phrases", "Books", "Academia", "Research Papers"]) {
      const a = artwork(await renderNode({ slug: "mardy", category }));
      const b = artwork(await renderNode({ slug: "nowt", category }));
      expect(a, category).not.toBe(b);
    }
  });
});

describe("accessibility", () => {
  it("hides the whole artwork from assistive technology", async () => {
    const hero = card(await renderNode());
    const art = /<div class="nd-art [^>]*aria-hidden="true">([\s\S]*?)<p class="nd-art-note">/.exec(hero);
    expect(art).not.toBeNull();
    // Both the drawing and its lettering are inside the hidden element.
    expect(art![1]).toContain("<svg");
    expect(art![1]).toContain("nd-art-initial");
    expect(art![1]).toContain("nd-art-category");
  });

  it("carries no image role, label, title or alt text that could describe a photograph", async () => {
    const hero = card(await renderNode());
    expect(hero).not.toMatch(/\srole=|aria-label|aria-labelledby|<title|<desc|\salt=|<img|<image/);
  });
});

describe("no JavaScript and no nonce-blocked markup", () => {
  it("renders no inline style attribute and no inline script", async () => {
    const html = await renderNode();
    expect(html).not.toMatch(/\sstyle=/);
    expect(card(html)).not.toMatch(/<script|<style|\son[a-z]+=|href=|url\(/);
    // The only script on the page is the structured data block, which is not executed.
    expect([...html.matchAll(/<script[^>]*>/g)].map((m) => m[0])).toEqual([
      expect.stringContaining('type="application/ld+json"'),
    ]);
  });

  it("pins the component source: server only, nothing inline, nothing variable, nothing fetched", () => {
    const source = readFileSync(new URL("../../src/app/_components/GeneratedCard.tsx", import.meta.url), "utf8")
      .replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, " ");
    // Positive control: the right file was read and comment stripping left the code.
    expect(source).toContain("export function GeneratedCard");
    expect(source).not.toMatch(/use client/);
    expect(source).not.toMatch(/style\s*=|<script|<style|dangerouslySetInnerHTML/);
    expect(source).not.toMatch(/\bon[A-Z]\w*=|\buse(Effect|State|Ref|LayoutEffect)\b/);
    expect(source).not.toMatch(/Math\.random|\bDate\b|performance\.now|crypto\./);
    expect(source).not.toMatch(/\bfetch\(|https?:|url\(|xlinkHref|href=|<image/);
  });
});

describe("legibility of the card's lettering", () => {
  const css = readFileSync("src/app/globals.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\s+/g, " ");
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (a: string, b: string) =>
    (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);

  it("sits on a solid plate, not directly on the artwork", () => {
    expect(css).toMatch(/\.nd-art-plate \{[^}]*position: relative;[^}]*background: var\(--panel-ink\);/);
    expect(css).toMatch(/\.nd-art-category \{[^}]*color: var\(--ink\);/);
    expect(css).toMatch(/\.nd-art-initial \{[^}]*color: var\(--c\);/);
    expect(css).toMatch(/\.nd-hero \.nd-art-note \{[^}]*color: var\(--ink\); background: var\(--panel-ink\);/);
  });

  it("meets WCAG AA for the text and for every category's initial", () => {
    const token = (name: string) => new RegExp(`--${name}: (#[0-9a-fA-F]{6})`).exec(css)![1]!;
    const plate = token("panel-ink");
    expect(contrast(token("ink"), plate)).toBeGreaterThanOrEqual(4.5);
    for (let slot = 0; slot < 22; slot += 1) expect(contrast(token(`cat-${slot}`), plate), `cat-${slot}`).toBeGreaterThanOrEqual(4.5);
  });
});
