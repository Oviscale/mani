import { describe, expect, it } from "vitest";
import { toGraphPayload, currentRows, planCorrection, type EntityRow, type EdgeRow } from "@/lib/graph/shape";

function ent(id: number, over: Partial<EntityRow> = {}): EntityRow {
  return {
    id,
    slug: `n${id}`,
    label: `Node ${id}`,
    type: "place",
    category: "Why You Love Manchester",
    community: "mcr",
    content_location: null,
    temporal_from: null,
    temporal_to: null,
    source: null,
    contributor_id: null,
    recorded_at: "2026-11-06T00:00:00Z",
    superseded_at: null,
    supersedes: null,
    origin_tag: "seed",
    status: "published",
    ...over,
  };
}
function edge(src: number, dst: number, over: Partial<EdgeRow> = {}): EdgeRow {
  return { id: src * 1000 + dst, src, dst, rel: "near", confidence: 1, source: null, superseded_at: null, ...over };
}

describe("currentRows", () => {
  it("keeps only rows that are not superseded", () => {
    const rows = [ent(1), ent(2, { superseded_at: "2026-11-06T01:00:00Z" })];
    expect(currentRows(rows).map((r) => r.id)).toEqual([1]);
  });
});

describe("toGraphPayload", () => {
  it("includes current published nodes and computes degree", () => {
    const p = toGraphPayload([ent(1), ent(2), ent(3)], [edge(1, 2), edge(1, 3)]);
    expect(p.nodes.map((n) => n.id).sort()).toEqual([1, 2, 3]);
    expect(p.nodes.find((n) => n.id === 1)!.degree).toBe(2);
    expect(p.edges).toHaveLength(2);
  });

  it("marks a node evidenced from a reference link even when source is not a URL", () => {
    const [n] = toGraphPayload(
      [ent(1, { source: "A printed handbook, 1951", references_json: [{ kind: "web", title: "Wikipedia", url: "https://en.wikipedia.org/wiki/X" }] })],
      [],
    ).nodes;
    expect(n?.evidenced).toBe(true);
    expect(n?.sourceUrl).toBe("https://en.wikipedia.org/wiki/X");
  });

  it("marks a node unverified when neither source nor references give a URL", () => {
    const [n] = toGraphPayload([ent(1, { source: null, references_json: null })], []).nodes;
    expect(n?.evidenced).toBe(false);
    expect(n?.sourceUrl).toBeNull();
  });

  it("excludes pending and removed nodes, and any edge touching them", () => {
    const p = toGraphPayload([ent(1), ent(2, { status: "pending" })], [edge(1, 2)]);
    expect(p.nodes.map((n) => n.id)).toEqual([1]);
    expect(p.edges).toHaveLength(0);
  });

  it("after a correction, shows only the new row (old is kept but filtered out)", () => {
    const old = ent(1, { label: "Old", superseded_at: "2026-11-06T02:00:00Z" });
    const corrected = ent(2, { label: "New", supersedes: 1 });
    const p = toGraphPayload([old, corrected], []);
    expect(p.nodes.map((n) => n.label)).toEqual(["New"]);
  });

  it("drops superseded edges", () => {
    const p = toGraphPayload([ent(1), ent(2)], [edge(1, 2, { superseded_at: "2026-11-06T03:00:00Z" })]);
    expect(p.edges).toHaveLength(0);
  });
});

describe("planCorrection", () => {
  it("closes the previous row and links the new one to it", () => {
    expect(planCorrection(7, "2026-11-06T04:00:00Z")).toEqual({
      closePrev: { id: 7, superseded_at: "2026-11-06T04:00:00Z" },
      linkNewTo: 7,
    });
  });
});
