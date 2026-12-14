import { describe, expect, it } from "vitest";
import { entityJsonLd } from "@/lib/graph/jsonld";
import type { EntityRow } from "@/lib/graph/shape";

function ent(over: Partial<EntityRow> = {}): EntityRow {
  return {
    id: 1,
    slug: "manchester",
    label: "Manchester",
    type: "place",
    category: "Why You Love Manchester",
    community: null,
    content_location: null,
    temporal_from: null,
    temporal_to: null,
    source: null,
    contributor_id: null,
    recorded_at: "2026-11-06T14:45:09.000Z",
    superseded_at: null,
    supersedes: null,
    origin_tag: "seed",
    status: "published",
    ...over,
  };
}

describe("entityJsonLd - hydration signals", () => {
  it("emits dateModified from hydrated_at, so a reader can see how fresh the entry is", () => {
    const out = entityJsonLd(ent({ hydrated_at: "2026-12-13T21:00:00.000Z" }));
    expect(out.dateModified).toBe("2026-12-13T21:00:00.000Z");
  });

  it("CONTROL omits dateModified entirely when the entry has never been hydrated", () => {
    expect("dateModified" in entityJsonLd(ent())).toBe(false);
  });

  it("carries publisher and the access date on each citation", () => {
    const out = entityJsonLd(
      ent({
        references_json: [
          { kind: "web", title: "City population", url: "https://example.org/p", publisher: "ONS", accessed: "2026-12-01" },
        ],
      }),
    );
    const cite = (out.citation as Record<string, unknown>[])[0]!;
    expect(cite.publisher).toEqual({ "@type": "Organization", name: "ONS" });
    expect(cite.dateAccessed).toBe("2026-12-01");
  });

  it("CONTROL leaves publisher and dateAccessed off a reference that records neither", () => {
    const out = entityJsonLd(ent({ references_json: [{ kind: "web", title: "Bare", url: "https://example.org/b" }] }));
    const cite = (out.citation as Record<string, unknown>[])[0]!;
    expect("publisher" in cite).toBe(false);
    expect("dateAccessed" in cite).toBe(false);
  });

  it("takes the description from the lead, not from a section heading", () => {
    const out = entityJsonLd(ent({ summary: "Manchester is a city.\n\n## History\n\nIt began." }));
    expect(out.description).toBe("Manchester is a city.");
  });

  it("strips citation markers from the description, so no [1] reaches a search result", () => {
    const references_json = [
      { kind: "web" as const, title: "One", url: "https://example.org/1" },
      { kind: "web" as const, title: "Two", url: "https://example.org/2" },
    ];
    const out = entityJsonLd(ent({ summary: "Manchester is a city [1] in England [2].", references_json }));
    expect(out.description).toBe("Manchester is a city in England.");
  });

  it("emits a citation url only when it is http(s) and carries no credentials", () => {
    const out = entityJsonLd(
      ent({
        references_json: [
          { kind: "web", title: "Good", url: "https://example.org/a" },
          { kind: "web", title: "Script", url: "javascript:alert(1)" },
          { kind: "web", title: "Creds", url: "https://user:pw@example.org/c" },
          { kind: "web", title: "Garbage", url: "not a url" },
          { kind: "book", title: "Print only" },
        ],
      }),
    );
    const cites = out.citation as Record<string, unknown>[];
    expect(cites.map((c) => c.name)).toEqual(["Good", "Script", "Creds", "Garbage", "Print only"]);
    expect(cites.map((c) => c.url)).toEqual(["https://example.org/a", undefined, undefined, undefined, undefined]);
  });
});
