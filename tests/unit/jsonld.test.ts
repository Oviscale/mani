import { describe, expect, it } from "vitest";
import { entityJsonLd, jsonLdScript } from "@/lib/graph/jsonld";
import type { EntityRow } from "@/lib/graph/shape";

function ent(over: Partial<EntityRow> = {}): EntityRow {
  return {
    id: 1,
    slug: "alan-turing",
    label: "Alan Turing",
    type: "person",
    category: "Manchester AI & Technology",
    community: "uom",
    content_location: "University of Manchester",
    temporal_from: 1948,
    temporal_to: 1954,
    source: "Programmer's handbook, 1951",
    contributor_id: null,
    recorded_at: "2026-11-06T00:00:00Z",
    superseded_at: null,
    supersedes: null,
    origin_tag: "seed",
    status: "published",
    ...over,
  };
}

describe("entityJsonLd", () => {
  it("maps the type to a schema.org type and carries the shared properties", () => {
    const j = entityJsonLd(ent());
    expect(j["@context"]).toBe("https://schema.org");
    expect(j["@type"]).toBe("Person");
    expect(j.name).toBe("Alan Turing");
    expect(j.temporalCoverage).toBe("1948/1954");
    expect(j.isBasedOn).toBe("Programmer's handbook, 1951");
    expect((j.contentLocation as Record<string, unknown>).name).toBe("University of Manchester");
    expect(j.license).toMatch(/by-sa\/4\.0/);
  });

  it("emits a single year when there is no end", () => {
    expect(entityJsonLd(ent({ temporal_to: null })).temporalCoverage).toBe("1948");
  });

  it("falls back to CreativeWork for an unknown type", () => {
    expect(entityJsonLd(ent({ type: "weird" }))["@type"]).toBe("CreativeWork");
  });
});

describe("jsonLdScript", () => {
  it("escapes '<' so the JSON cannot break out of a script element", () => {
    const s = jsonLdScript({ name: "</script><script>alert(1)" });
    expect(s).not.toContain("</script>");
    expect(s).toContain("\\u003c");
  });
});
