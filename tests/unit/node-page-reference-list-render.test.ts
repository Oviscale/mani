// The node page's reference list, rendered for real.
//
// Why: seven mutations in the reference list and the Evidenced chip of
// src/app/node/[slug]/page.tsx survived the whole suite. Each one changed what a
// reader sees (a link, a back-link, a not-cited marker, a publisher, an accessed
// date, a provenance note, a chip glyph) and no test read that markup back. These
// tests call NodePage, render the element tree with react-dom/server, and assert on
// the markup, so each mutation has a test that fails under it.
//
// Only the database boundary is mocked, exactly as in node-page-provenance-render
// and node-page-offline-chip: the two content-repo fetches. next/headers and
// next/navigation are stubbed because they need a live request. No network.

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EntityRow, WikiReference } from "@/lib/graph/shape";

const db = vi.hoisted(() => ({
  fetchPublishedEntity: vi.fn(),
  fetchEntityRelations: vi.fn(),
}));

vi.mock("@/lib/db/content-repo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/content-repo")>()),
  fetchPublishedEntity: db.fetchPublishedEntity,
  fetchEntityRelations: db.fetchEntityRelations,
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import NodePage from "@/app/node/[slug]/page";

/** Filled circle U+25CF marks an evidenced entry; hollow circle U+25CB an unverified one. */
const FILLED = "●";
const HOLLOW = "○";

function entity(over: Partial<EntityRow> = {}): EntityRow {
  const base: EntityRow = {
    id: 1,
    slug: "fixture-node",
    label: "Fixture Node",
    type: "place",
    category: "places",
    community: null,
    content_location: "Ancoats",
    temporal_from: null,
    temporal_to: null,
    source: null,
    contributor_id: null,
    recorded_at: "2026-12-01T00:00:00Z",
    superseded_at: null,
    supersedes: null,
    origin_tag: "test",
    status: "published",
    summary: null,
    references_json: [],
    hydrated_at: null,
  };
  return { ...base, ...over };
}

async function renderNode(over: Partial<EntityRow> = {}): Promise<string> {
  db.fetchPublishedEntity.mockResolvedValue(entity(over));
  const tree = await NodePage({ params: Promise.resolve({ slug: "fixture-node" }) });
  return renderToStaticMarkup(tree);
}

/** Visible text: tags removed, whitespace collapsed. */
function plain(html: string): string {
  return html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

/** The inner markup of one reference list entry, by its one-based number. */
function refItem(html: string, n: number): string {
  const m = new RegExp(`<li id="ref-${n}">([\\s\\S]*?)</li>`).exec(html);
  if (!m) throw new Error(`reference ${n} not rendered`);
  return m[1]!;
}

/** The id of the in-text citation that links to reference n (its first occurrence). */
function citationIdFor(html: string, n: number): string {
  const m = new RegExp(`<sup class="nd-cite" id="([^"]+)"><a href="#ref-${n}"`).exec(html);
  if (!m) throw new Error(`citation for reference ${n} not rendered`);
  return m[1]!;
}

/** The Evidenced/Unverified chip: its tone, its glyph and its label, read separately. */
function chip(html: string): { tone: string; glyph: string; label: string } {
  const m = /<span class="nd-chip nd-chip--(ok|warn)"><span aria-hidden="true">([^<]*)<\/span> (Evidenced|Unverified)<\/span>/.exec(html);
  if (!m) throw new Error("status chip not rendered");
  return { tone: m[1]!, glyph: m[2]!, label: m[3]! };
}

// Reference 1 is cited by the body's [1] marker and carries a publisher and an
// accessed date. Reference 2 is uncited and its link is a javascript: URL, which
// must never become an anchor. The body cites only reference 1.
const REFS: WikiReference[] = [
  { kind: "web", title: "Alpha Survey", url: "https://alpha.example/survey", publisher: "Carnegie Publishing", accessed: "2020-01-01" },
  { kind: "web", title: "Beta Archive", url: "javascript:alert(1)" },
];
const BODY = "Lead claim.[1]";

beforeEach(() => {
  db.fetchEntityRelations.mockResolvedValue([]);
});

describe("node page - reference list links", () => {
  it("links a reference to its own http(s) url", async () => {
    const html = await renderNode({ summary: BODY, references_json: REFS });
    expect(refItem(html, 1)).toContain('href="https://alpha.example/survey"');
  });

  it("does not put a javascript: url into a reference anchor", async () => {
    const html = await renderNode({ summary: BODY, references_json: REFS });
    expect(refItem(html, 2)).not.toContain("javascript:");
  });

  it("CONTROL still lists the javascript: reference by its title", async () => {
    const html = await renderNode({ summary: BODY, references_json: REFS });
    expect(refItem(html, 2)).toContain("<cite>Beta Archive</cite>");
  });
});

describe("node page - back-links", () => {
  it("a cited reference links back to its citation in the text", async () => {
    const html = await renderNode({ summary: BODY, references_json: REFS });
    const id = citationIdFor(html, 1);
    expect(refItem(html, 1)).toContain(`href="#${id}"`);
  });

  it("an uncited reference links back to no citation", async () => {
    const html = await renderNode({ summary: BODY, references_json: REFS });
    expect(refItem(html, 2)).not.toContain('href="#cite-');
  });
});

describe("node page - not-cited marker", () => {
  it("a cited reference does not carry the not-cited marker", async () => {
    const html = await renderNode({ summary: BODY, references_json: REFS });
    expect(refItem(html, 1)).not.toContain("not cited in the text");
    expect(refItem(html, 1)).not.toContain('class="nd-uncited"');
  });

  it("an uncited reference carries the not-cited marker", async () => {
    const html = await renderNode({ summary: BODY, references_json: REFS });
    expect(refItem(html, 2)).toContain('<small class="nd-uncited">not cited in the text</small>');
  });
});

describe("node page - reference metadata", () => {
  it("shows the publisher of a reference", async () => {
    const html = await renderNode({ summary: BODY, references_json: REFS });
    expect(plain(refItem(html, 1))).toContain("· Carnegie Publishing");
  });

  it("shows the accessed date of a reference", async () => {
    const html = await renderNode({ summary: BODY, references_json: REFS });
    expect(plain(refItem(html, 1))).toContain("· accessed 2020-01-01");
  });
});

describe("node page - provenance source note", () => {
  it("renders the provenance source note when the entity has its own source", async () => {
    const html = await renderNode({ source: "https://primary.example/record", summary: BODY, references_json: REFS });
    expect(html).toMatch(/<p class="nd-note">Provenance source: <a href="https:\/\/primary\.example\/record"/);
  });

  it("CONTROL omits the provenance source note when a listed reference already gives that url", async () => {
    const html = await renderNode({ source: "https://alpha.example/survey", summary: BODY, references_json: REFS });
    expect(html).not.toContain('<p class="nd-note">Provenance source:');
  });
});

describe("node page - Evidenced chip glyph", () => {
  it("an evidenced entry shows the filled glyph", async () => {
    const html = await renderNode({ source: "https://primary.example/record", references_json: [] });
    expect(chip(html)).toEqual({ tone: "ok", glyph: FILLED, label: "Evidenced" });
  });

  it("an unverified entry shows the hollow glyph", async () => {
    const html = await renderNode({ source: null, references_json: [] });
    expect(chip(html)).toEqual({ tone: "warn", glyph: HOLLOW, label: "Unverified" });
  });
});
