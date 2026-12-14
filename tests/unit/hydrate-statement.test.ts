import { describe, expect, it } from "vitest";
import { buildHydrateStatement, type HydrateWrite } from "@/lib/db/hydrate-statement";

const LEAD = {
  url: "https://upload.wikimedia.org/lead.jpg",
  source_url: "https://commons.wikimedia.org/wiki/File:lead.jpg",
  alt: "ALT-TEXT",
  caption: "CAPTION-TEXT",
  license: "LICENCE-LABEL",
  attribution: "ATTRIBUTION-LINE",
};
const FACTS = [{ label: "Founded", value: "AD 79", as_of: null, source_url: null }];

function write(over: Partial<HydrateWrite> = {}): HydrateWrite {
  return {
    slug: "SLUG-VALUE",
    summary: "  SUMMARY-VALUE  ",
    references: [{ kind: "web", title: "REF-TITLE" }],
    gallery: [LEAD],
    lead: LEAD,
    facts: FACTS,
    factsColumnAvailable: true,
    ...over,
  };
}

/** Read `column = $n` pairs straight out of the SQL text, independently of the builder's own bookkeeping. */
function columnParams(sql: string, params: unknown[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const m of sql.matchAll(/(\w+)\s*=\s*\$(\d+)/g)) out[m[1]!] = params[Number(m[2]) - 1];
  return out;
}

function placeholders(sql: string): number[] {
  return [...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])).sort((a, b) => a - b);
}

describe("buildHydrateStatement", () => {
  it("with a lead image and facts, writes eleven parameters with facts last", () => {
    const { sql, params } = buildHydrateStatement(write());
    expect(params).toHaveLength(11);
    expect(placeholders(sql)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(sql).toMatch(/facts = \$11::jsonb/);
    expect(sql).toContain("media_state = 'approved'");
  });

  it("without a lead image, facts take the fifth parameter and no media column is touched", () => {
    const { sql, params } = buildHydrateStatement(write({ lead: null }));
    expect(params).toHaveLength(5);
    expect(placeholders(sql)).toEqual([1, 2, 3, 4, 5]);
    expect(sql).toMatch(/facts = \$5::jsonb/);
    expect(sql).not.toContain("media_");
  });

  it("with the facts column gated off, never names the column, with or without a lead", () => {
    const withLead = buildHydrateStatement(write({ factsColumnAvailable: false }));
    expect(withLead.sql).not.toContain("facts");
    expect(withLead.params).toHaveLength(10);
    const bare = buildHydrateStatement(write({ factsColumnAvailable: false, lead: null }));
    expect(bare.sql).not.toContain("facts");
    expect(bare.params).toHaveLength(4);
  });

  it("leaves the facts column alone when the entry has no facts, rather than writing an empty list over it", () => {
    const { sql, params } = buildHydrateStatement(write({ facts: [] }));
    expect(sql).not.toContain("facts");
    expect(params).toHaveLength(10);
  });

  it("CONTROL every named column lines up with the parameter that carries its value", () => {
    const w = write();
    const { sql, params } = buildHydrateStatement(w);
    expect(columnParams(sql, params)).toEqual({
      slug: "SLUG-VALUE",
      summary: "SUMMARY-VALUE",
      references_json: JSON.stringify(w.references),
      gallery: JSON.stringify(w.gallery),
      media_url: LEAD.url,
      media_caption: "CAPTION-TEXT",
      media_alt: "ALT-TEXT",
      media_attribution: "ATTRIBUTION-LINE",
      media_license: "LICENCE-LABEL",
      media_rights: "LICENCE-LABEL",
      facts: JSON.stringify(FACTS),
    });
  });

  it("CONTROL the same alignment holds without a lead image", () => {
    const w = write({ lead: null });
    const { sql, params } = buildHydrateStatement(w);
    expect(columnParams(sql, params)).toEqual({
      slug: "SLUG-VALUE",
      summary: "SUMMARY-VALUE",
      references_json: JSON.stringify(w.references),
      gallery: JSON.stringify(w.gallery),
      facts: JSON.stringify(FACTS),
    });
  });

  it("CONTROL no placeholder is used twice and none is left without a value", () => {
    for (const w of [write(), write({ lead: null }), write({ factsColumnAvailable: false }), write({ lead: null, facts: [] })]) {
      const { sql, params } = buildHydrateStatement(w);
      const used = placeholders(sql);
      expect(new Set(used).size).toBe(used.length);
      expect(used).toEqual(params.map((_p, i) => i + 1));
    }
  });

  it("only ever updates the current published row for the slug", () => {
    const { sql } = buildHydrateStatement(write());
    expect(sql).toMatch(/where slug = \$1 and superseded_at is null and status = 'published'/);
    expect(sql).toContain("hydrated_at = now()");
  });

  it("stores null, not undefined, for a lead image with no caption or attribution", () => {
    const { sql, params } = buildHydrateStatement(write({ lead: { ...LEAD, caption: undefined, attribution: undefined } }));
    const cols = columnParams(sql, params);
    expect(cols.media_caption).toBeNull();
    expect(cols.media_attribution).toBeNull();
  });
});
