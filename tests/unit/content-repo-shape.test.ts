import { describe, expect, it } from "vitest";
import {
  ENTITY_COLS,
  FACTS_COLUMN_AVAILABLE,
  RELATIONS_SQL,
  isoTimestamp,
  normaliseTimestamps,
  relationArrow,
  type ContentRelation,
} from "@/lib/db/content-repo";

function rel(over: Partial<ContentRelation> = {}): ContentRelation {
  return { label: "Salford", slug: "salford", rel: "borders", direction: "out", confidence: 1, edge_source: null, ...over };
}

describe("ENTITY_COLS", () => {
  it("selects the hydration columns the node page renders", () => {
    for (const col of ["summary", "references_json", "gallery", "hydrated_at", "media_license", "media_rights"]) {
      expect(ENTITY_COLS, `missing ${col}`).toContain(col);
    }
  });

  it("selects facts only when migration 007 is recorded as applied", () => {
    // Selecting a column the database does not have rejects the whole query, so
    // the infobox column must not be read until 007 has run.
    expect(ENTITY_COLS.includes(", facts,")).toBe(FACTS_COLUMN_AVAILABLE);
  });

  it("CONTROL the gate is currently closed, pending migration 007 on production", () => {
    expect(FACTS_COLUMN_AVAILABLE).toBe(false);
    expect(ENTITY_COLS).not.toContain(", facts,");
  });

  it("CONTROL does not select the moderation columns, which are not public", () => {
    for (const col of ["moderation_reason", "moderation_actor", "appeal_used_at"]) {
      expect(ENTITY_COLS).not.toContain(col);
    }
  });
});

describe("RELATIONS_SQL", () => {
  it("carries the edge's own direction, confidence and source, not just the far label", () => {
    expect(RELATIONS_SQL).toContain("direction");
    expect(RELATIONS_SQL).toContain("confidence");
    expect(RELATIONS_SQL).toContain("edge_source");
  });

  it("derives direction from which end of the edge the entity sits on", () => {
    expect(RELATIONS_SQL).toMatch(/case\s+when\s+x\.src\s*=\s*\$1\s+then\s+'out'\s+else\s+'in'\s+end/i);
  });

  it("CONTROL still excludes superseded edges and unpublished entities", () => {
    expect(RELATIONS_SQL).toContain("x.superseded_at is null");
    expect(RELATIONS_SQL).toContain("e.superseded_at is null");
    expect(RELATIONS_SQL).toContain("e.status = 'published'");
  });
});

// The Neon driver's default type parsers return timestamptz as a Date object, not
// the string EntityRow declares. A Date reaching a dateTime attribute renders as
// "Sun Dec 13 2026 21:00:00 GMT+0000 (...)", which is not a valid datetime value.
describe("timestamps at the database boundary", () => {
  it("turns a Date from the driver into an ISO 8601 string", () => {
    expect(isoTimestamp(new Date("2026-12-13T21:00:00.000Z"))).toBe("2026-12-13T21:00:00.000Z");
  });

  it("leaves a string as it is, and maps null, undefined and an invalid Date to null", () => {
    expect(isoTimestamp("2026-11-06T00:00:00Z")).toBe("2026-11-06T00:00:00Z");
    expect(isoTimestamp(null)).toBeNull();
    expect(isoTimestamp(undefined)).toBeNull();
    expect(isoTimestamp(new Date("nonsense"))).toBeNull();
  });

  it("normalises every timestamp column on a row and touches nothing else", () => {
    const row = {
      slug: "manchester",
      recorded_at: new Date("2026-11-06T14:45:09.000Z"),
      hydrated_at: new Date("2026-12-13T21:00:00.000Z"),
      superseded_at: null,
      temporal_from: 79,
    };
    expect(normaliseTimestamps(row as never)).toEqual({
      slug: "manchester",
      recorded_at: "2026-11-06T14:45:09.000Z",
      hydrated_at: "2026-12-13T21:00:00.000Z",
      superseded_at: null,
      temporal_from: 79,
    });
  });

  it("CONTROL does not add a timestamp key the row did not select", () => {
    expect(normaliseTimestamps({ slug: "x", recorded_at: new Date("2026-11-06T00:00:00.000Z") } as never)).toEqual({
      slug: "x",
      recorded_at: "2026-11-06T00:00:00.000Z",
    });
  });
});

describe("relationArrow", () => {
  it("points away for an outbound edge and towards for an inbound one", () => {
    expect(relationArrow(rel({ direction: "out" }))).toBe("→");
    expect(relationArrow(rel({ direction: "in" }))).toBe("←");
  });

  it("CONTROL an unknown direction falls back to a neutral mark, never a wrong arrow", () => {
    expect(relationArrow(rel({ direction: "sideways" as never }))).toBe("—");
  });
});
