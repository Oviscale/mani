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
  it("with a lead image and facts, writes thirteen parameters with facts eleventh", () => {
    // LEAD carries no intrinsic size, so two more parameters follow the eleven:
    // one for each url guard that clears a stale media_width/media_height.
    const { sql, params } = buildHydrateStatement(write());
    expect(params).toHaveLength(13);
    expect(placeholders(sql)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(sql).toMatch(/facts = \$11::jsonb/);
    expect(sql).toContain("media_state = 'approved'");
  });

  it("with a lead image whose size resolved, the two size columns carry values not guards", () => {
    // The same write with a resolved size takes no guard, so media_width and
    // media_height are the twelfth and thirteenth VALUES rather than two guards.
    const { sql, params } = buildHydrateStatement(write({ lead: { ...LEAD, width: 1280, height: 960 } }));
    expect(params).toHaveLength(13);
    expect(placeholders(sql)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(columnParams(sql, params).media_width).toBe(1280);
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
    expect(withLead.params).toHaveLength(12);
    const bare = buildHydrateStatement(write({ factsColumnAvailable: false, lead: null }));
    expect(bare.sql).not.toContain("facts");
    expect(bare.params).toHaveLength(4);
  });

  it("leaves the facts column alone when the entry has no facts, rather than writing an empty list over it", () => {
    const { sql, params } = buildHydrateStatement(write({ facts: [] }));
    expect(sql).not.toContain("facts");
    expect(params).toHaveLength(12);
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

describe("the lead image's intrinsic size reaches the database", () => {
  // Without this, an image published from now on stores no size, heroFit sees null
  // and falls back to cropping, and the upscaling defect returns for new content
  // while the 203 backfilled rows stay correct. The backfill is not the fix; this
  // is. Measured 1 January 2027: 59 of 203 approved images are scaled more than 2x
  // by the hero.
  it("writes media_width and media_height when the lead carries them", () => {
    const { sql, params } = buildHydrateStatement(write({
      lead: { ...LEAD, width: 1280, height: 960 },
    }));
    const cols = columnParams(sql, params);
    expect(cols.media_width).toBe(1280);
    expect(cols.media_height).toBe(960);
  });

  it("writes no guard at all when the size did resolve", () => {
    const { sql } = buildHydrateStatement(write({ lead: { ...LEAD, width: 1280, height: 960 } }));
    expect(sql).not.toContain("case when");
  });

  it("clears a stale size when the lead image is replaced by one whose size did not resolve", () => {
    // The defect this pins: the previous image's media_width/media_height stayed
    // standing behind a NEW media_url, so heroFit computed an upscale factor for
    // an image that is no longer on the page - a confident wrong answer where the
    // honest one is "unknown". Both columns are nulled if and only if the stored
    // url differs from the one being written.
    const { sql, params } = buildHydrateStatement(write({ lead: LEAD }));
    for (const col of ["media_width", "media_height"] as const) {
      const m = sql.match(
        new RegExp(`${col} = case when entities\\.media_url is distinct from \\$(\\d+) then null else entities\\.${col} end`),
      );
      expect(m, `${col} is not guarded on a url change`).not.toBeNull();
      // The guard must compare against the url this statement writes, not some
      // other parameter that happens to sit at that index.
      expect(params[Number(m![1]) - 1]).toBe(LEAD.url);
    }
  });

  it("keeps a resolved size for the same image, because the guard falls through to the stored value", () => {
    // A backfilled row already holds a correct size for this exact url. The else
    // arm is what stops the same statement erasing it.
    const { sql } = buildHydrateStatement(write({ lead: LEAD }));
    expect(sql).toContain("else entities.media_width end");
    expect(sql).toContain("else entities.media_height end");
  });

  it("omits both columns when there is no lead image at all", () => {
    const { sql } = buildHydrateStatement(write({ lead: null }));
    expect(sql).not.toMatch(/media_width/);
    expect(sql).not.toMatch(/media_height/);
  });

  it("writes neither column's value when only one dimension is known", () => {
    // A width with no height cannot produce an upscale factor, so storing half a
    // pair buys nothing and a partial row reads as if the size were resolved. The
    // pair is unresolved, so both columns take the url guard instead of a value.
    for (const half of [{ width: 1280 }, { height: 960 }]) {
      const { sql, params } = buildHydrateStatement(write({ lead: { ...LEAD, ...half } }));
      const cols = columnParams(sql, params);
      expect(cols.media_width).toBeUndefined();
      expect(cols.media_height).toBeUndefined();
      expect(sql).toContain("else entities.media_width end");
      expect(params).not.toContain(1280);
      expect(params).not.toContain(960);
    }
  });

  it("refuses a non-finite dimension rather than storing it", () => {
    // The mutation round's ten mutants all died, but an ELEVENTH that nobody had
    // written survives: delete `Number.isFinite(n) && ` from usableDim and every
    // pin stays green, because no fixture ever supplied Infinity or NaN. A
    // non-finite width reaches entities_media_dims_chk as a value Postgres cannot
    // store in an int column and fails the whole hydrate transaction.
    for (const bad of [{ width: Infinity, height: 960 }, { width: 1280, height: NaN }, { width: -Infinity, height: 960 }]) {
      const { sql, params } = buildHydrateStatement(write({ lead: { ...LEAD, ...bad } }));
      const cols = columnParams(sql, params);
      expect(cols.media_width).toBeUndefined();
      expect(cols.media_height).toBeUndefined();
      expect(params.some((p) => typeof p === "number" && !Number.isFinite(p))).toBe(false);
      expect(sql).toContain("else entities.media_width end");
    }
  });

  it("refuses a zero or negative dimension rather than storing it", () => {
    // entities_media_dims_chk (migration 009) rejects these at the database, which
    // would fail the whole hydrate transaction. Drop them here instead - and since
    // that leaves the size unresolved, the url guard applies.
    for (const bad of [{ width: 0, height: 960 }, { width: 1280, height: -5 }]) {
      const { sql, params } = buildHydrateStatement(write({ lead: { ...LEAD, ...bad } }));
      const cols = columnParams(sql, params);
      expect(cols.media_width).toBeUndefined();
      expect(cols.media_height).toBeUndefined();
      expect(params).not.toContain(0);
      expect(params).not.toContain(-5);
      expect(sql).toContain("else entities.media_height end");
    }
  });
});
