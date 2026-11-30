import { describe, expect, it } from "vitest";
import { entityJsonLd, jsonLdScript, siteJsonLd } from "@/lib/graph/jsonld";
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

  it("emits a permanent URL, creation date, and opaque contributor identifier", () => {
    const j = entityJsonLd(ent({ contributor_id: "mani:contrib/abc123" }));
    expect(j.url).toBe("https://mani.manchesteraiguild.com/node/alan-turing");
    expect(j.dateCreated).toBe("2026-11-06T00:00:00Z");
    expect(j.contributor).toEqual({ "@type": "Person", identifier: "mani:contrib/abc123" });
  });

  it("falls back to CreativeWork for an unknown type", () => {
    expect(entityJsonLd(ent({ type: "weird" }))["@type"]).toBe("CreativeWork");
  });

  it("carries hydrated content: description, licensed image and references as citations", () => {
    const j = entityJsonLd(ent({
      summary: "First paragraph of real facts.\n\nSecond paragraph.",
      media_state: "approved",
      media_url: "https://upload.wikimedia.org/wikipedia/commons/x.jpg",
      media_license: "CC BY-SA 4.0",
      references_json: [{ kind: "web", title: "Wikipedia: Alan Turing", url: "https://en.wikipedia.org/wiki/Alan_Turing" }],
    }));
    expect(j.description).toBe("First paragraph of real facts.");
    expect(j.image).toMatchObject({ "@type": "ImageObject", contentUrl: expect.stringContaining("upload.wikimedia.org") });
    expect(Array.isArray(j.citation)).toBe(true);
    expect((j.citation as Array<{ url?: string }>)[0]?.url).toBe("https://en.wikipedia.org/wiki/Alan_Turing");
  });

  it("omits hydrated fields when the entry is not hydrated", () => {
    const j = entityJsonLd(ent());
    expect(j.description).toBeUndefined();
    expect(j.image).toBeUndefined();
    expect(j.citation).toBeUndefined();
  });
});

describe("siteJsonLd", () => {
  it("emits a WebSite and its publishing Organization with a CC BY-SA licence", () => {
    const graph = siteJsonLd()["@graph"] as Array<Record<string, unknown>>;
    const site = graph.find((n) => n["@type"] === "WebSite");
    const org = graph.find((n) => n["@type"] === "Organization");
    expect(site?.name).toBe("Manchester Mark Two");
    expect(String(site?.license)).toContain("by-sa/4.0");
    expect(site?.publisher).toEqual({ "@id": org?.["@id"] });
  });
});

describe("jsonLdScript", () => {
  it("escapes '<' so the JSON cannot break out of a script element", () => {
    const s = jsonLdScript({ name: "</script><script>alert(1)" });
    expect(s).not.toContain("</script>");
    expect(s).toContain("\\u003c");
  });
});
