// An entry evidenced ONLY by offline sources must read "Evidenced".
//
// 14 December 2026, found by adversarial review. The rendered tests pinned the
// chip for an entry with a link and for an entry with nothing, but never for one
// whose only sources are books with no url. Tying the chip to the evidence LINK
// instead of the source COUNT therefore passed the whole suite, while undoing
// df21af1 on the chip: an entry with two real books would read "Unverified"
// while the rail and the heading counted them. The page would contradict itself.
//
// The rail legitimately says "Evidence unavailable" for such an entry, because
// there is nothing to link to. The chip must still say Evidenced. Both are
// asserted here together, so neither can be "fixed" into agreeing with the other.

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { EntityRow, WikiReference } from "@/lib/graph/shape";

const db = vi.hoisted(() => ({ fetchPublishedEntity: vi.fn(), fetchEntityRelations: vi.fn() }));
vi.mock("@/lib/db/content-repo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/content-repo")>()),
  fetchPublishedEntity: db.fetchPublishedEntity,
  fetchEntityRelations: db.fetchEntityRelations,
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));

import NodePage from "@/app/node/[slug]/page";

const book = (author: string, title: string): WikiReference => ({ kind: "book", title, author });

function entity(over: Partial<EntityRow>): EntityRow {
  return {
    id: 1, slug: "fixture-node", label: "Fixture Node", type: "place", category: "places",
    community: null, content_location: "Ancoats", temporal_from: null, temporal_to: null,
    source: null, contributor_id: null, recorded_at: "2026-12-01T00:00:00Z", superseded_at: null,
    supersedes: null, origin_tag: "test", status: "published", summary: null,
    references_json: [], hydrated_at: null, ...over,
  } as EntityRow;
}

async function renderNode(over: Partial<EntityRow>): Promise<string> {
  db.fetchPublishedEntity.mockResolvedValue(entity(over));
  db.fetchEntityRelations.mockResolvedValue([]);
  return renderToStaticMarkup(await NodePage({ params: Promise.resolve({ slug: "fixture-node" }) }));
}

const plain = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

function chip(html: string): { tone: string; label: string } {
  const m = /<span class="nd-chip nd-chip--(ok|warn)">([\s\S]*?)<\/span><\/div>/.exec(html);
  if (!m) throw new Error("status chip not rendered");
  return { tone: m[1]!, label: plain(m[2]!).replace(/^[●○]\s*/, "") };
}

const summary = "A lead paragraph comfortably longer than the forty character minimum for a body.";

describe("the chip for an entry with offline sources only", () => {
  it("reads Evidenced even though there is no link to offer", async () => {
    const html = await renderNode({
      summary,
      references_json: [book("Alan Kidd", "Manchester: A History"), book("Glynis Cooper", "Salford: An Illustrated History")],
    });
    expect(chip(html)).toEqual({ tone: "ok", label: "Evidenced" });
    // The rail is honest about having nothing to link to, and that is not a
    // contradiction: the chip counts sources, the rail offers a destination.
    expect(html).toContain("Evidence unavailable");
    expect(plain(html)).toContain("2 distinct sources");
  });

  it("CONTROL one offline source is enough", async () => {
    const html = await renderNode({ summary, references_json: [book("Alan Kidd", "Manchester: A History")] });
    expect(chip(html).tone).toBe("ok");
    expect(plain(html)).toContain("1 distinct source");
  });

  it("CONTROL a reference with no author and no url leaves the chip dark", async () => {
    const html = await renderNode({ summary, references_json: [{ kind: "book", title: "Some Book" } as WikiReference] });
    expect(chip(html)).toEqual({ tone: "warn", label: "Unverified" });
    expect(plain(html)).toContain("0 distinct sources");
  });

  it("CONTROL no references at all leaves the chip dark", async () => {
    expect(chip(await renderNode({ summary, references_json: [] }))).toEqual({ tone: "warn", label: "Unverified" });
  });
});
