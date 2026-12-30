// Two defects found by looking at the published page in real Chrome, 30 December
// 2026. Neither was visible to any existing test, and both had shipped.
//
//   1. The rail carried TWO h2 elements reading "Key facts". The second block is
//      the record - recorded, last updated, contributor, source, licences - and
//      the aside's own aria-label already calls it provenance. A screen reader was
//      given two indistinguishable headings inside one region.
//
//   2. At 390px the image credit wraps to two lines, and over a 16/9 hero only
//      219px tall the chip covered the top third of the picture. On a biography it
//      sat across the subject's eyes. The overlay is right for a 560px desktop
//      hero and wrong for a phone.
//
// The heading is pinned on the RENDERED markup, because that is where the duplicate
// was. The hero rule is pinned on the stylesheet's own text, since the suite has no
// browser: the assertion names the breakpoint and the ratio as literals rather than
// importing them, so changing either turns this red instead of agreeing with it.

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

function entity(over: Partial<EntityRow>): EntityRow {
  return {
    id: 1, slug: "fixture-node", label: "Fixture Node", type: "person", category: "people",
    community: null, content_location: "Ancoats", temporal_from: null, temporal_to: null,
    source: null, contributor_id: null, recorded_at: "2026-12-01T00:00:00Z", superseded_at: null,
    supersedes: null, origin_tag: "test", status: "published", summary: null,
    references_json: [], hydrated_at: null, ...over,
  } as EntityRow;
}

async function renderNode(over: Partial<EntityRow> = {}): Promise<string> {
  db.fetchPublishedEntity.mockResolvedValue(entity({
    summary: "A lead paragraph comfortably longer than the forty character minimum for a body.",
    ...over,
  }));
  db.fetchEntityRelations.mockResolvedValue([]);
  return renderToStaticMarkup(await NodePage({ params: Promise.resolve({ slug: "fixture-node" }) }));
}

const headings = (html: string, text: string) =>
  [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)]
    .map((m) => m[1]!.replace(/<[^>]+>/g, "").trim())
    .filter((h) => h === text).length;

describe("the node rail's headings", () => {
  it("says Key facts once and Provenance once", async () => {
    const html = await renderNode();
    expect(headings(html, "Key facts")).toBe(1);
    expect(headings(html, "Provenance")).toBe(1);
  });

  it("CONTROL no h2 in the whole page is repeated", async () => {
    const all = [...(await renderNode()).matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)]
      .map((m) => m[1]!.replace(/<[^>]+>/g, "").trim())
      .filter(Boolean);
    expect(all.length).toBeGreaterThan(2);
    expect(new Set(all).size).toBe(all.length);
  });

  it("CONTROL the aside still announces both halves", async () => {
    expect(await renderNode()).toContain('aria-label="Key facts and provenance"');
  });
});

describe("the hero credit on a narrow viewport", () => {
  const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");
  // One match over whitespace-collapsed source, so the rule cannot be satisfied by
  // the same declarations sitting in an unrelated block elsewhere in the file.
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\s+/g, " ");

  it("gives the hero a taller frame and a full-width strip below 1100px", () => {
    expect(flat).toMatch(/@media \(max-width: 1099px\) \{ \.nd-hero \{ aspect-ratio: 4 \/ 3; \} \.nd-hero figcaption \{[^}]*left: 0;[^}]*max-width: none;[^}]*\}/);
  });

  it("CONTROL the desktop overlay is unchanged", () => {
    expect(flat).toMatch(/\.nd-hero figcaption \{ position: absolute; top: 0; right: 0; max-width: 70%;/);
    expect(flat).toMatch(/@media \(min-width: 1100px\) \{ \.nd-hero \{ aspect-ratio: auto; height: min\(62vh, 560px\); \} \}/);
  });

  it("CONTROL the two breakpoints meet without a gap or an overlap", () => {
    // 1099 and 1100. A gap would leave a width with neither rule; an overlap would
    // leave a width where both apply and the cascade decides.
    const narrow = Number(/@media \(max-width: (\d+)px\) \{ \.nd-hero \{ aspect-ratio: 4 \/ 3/.exec(flat)![1]);
    const wide = Number(/@media \(min-width: (\d+)px\) \{ \.nd-hero \{ aspect-ratio: auto/.exec(flat)![1]);
    expect(wide - narrow).toBe(1);
  });
});
