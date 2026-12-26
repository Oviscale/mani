import { describe, expect, it } from "vitest";
import { toGraphPayload, type EntityRow } from "@/lib/graph/shape";

function rows(n: number): EntityRow[] {
  return Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    slug: `n${i + 1}`,
    label: `Node ${i + 1}`,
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
  })) as EntityRow[];
}

describe("graph truncation is never silent", () => {
  it("reports that nothing was cut when everything fits", () => {
    const payload = toGraphPayload(rows(10), [], { requested: 5000 });
    expect(payload.truncated).toBe(false);
    expect(payload.nodes).toHaveLength(10);
  });

  it("flags truncation and drops the probe row when more exist than were asked for", () => {
    // fetchGraph asks for limit + 1. Getting limit + 1 back means there is at
    // least one more row, so the extra is removed and the flag is set.
    const payload = toGraphPayload(rows(11), [], { requested: 10 });
    expect(payload.nodes).toHaveLength(10);
    expect(payload.truncated).toBe(true);
  });

  it("CONTROL the 5,001st node does not vanish without a word", () => {
    // The live defect: fetchGraph(limit = 5000) returned exactly 5000 rows with
    // no signal, and validation.ts rejected any limit above 5000, so the
    // 5,001st entry and its edges disappeared silently.
    const payload = toGraphPayload(rows(5001), [], { requested: 5000 });
    expect(payload.nodes).toHaveLength(5000);
    expect(payload.truncated).toBe(true);
  });

  it("CONTROL a payload built with no limit never claims truncation", () => {
    expect(toGraphPayload(rows(5001), []).truncated).toBe(false);
  });

  it("keeps edges only between nodes that survived the cut", () => {
    const edges = [
      { id: 1, src: 1, dst: 2, rel: "near", confidence: 1, source: null, superseded_at: null },
      { id: 2, src: 1, dst: 11, rel: "near", confidence: 1, source: null, superseded_at: null },
    ];
    const payload = toGraphPayload(rows(11), edges, { requested: 10 });
    expect(payload.edges.map((e) => [e.src, e.dst])).toEqual([[1, 2]]);
  });
});
