// The REAL apply path of scripts/hydrate.ts, driven directly with a fake client.
//
// Adversarial review, second round: "No test drives the script's apply path."
// Everything between the gate's verdict and the database was reachable only by
// reading it — the mapping that feeds the gate, the gallery review, the facts,
// the ledger wording, the image count, and the exit code. The script now carries
// an isMain guard, like scripts/migrate.ts, so this file can import it without
// it opening a database.

import { afterEach, describe, expect, it } from "vitest";
import { buildWriteFor, writeChecked, type Checked } from "../../scripts/hydrate.ts";
import type { ApplyClient } from "@/lib/content/hydrate-apply";
import type { WikiReference } from "@/lib/graph/shape";

const ref = (over: Partial<WikiReference> = {}): WikiReference =>
  ({ kind: "web", title: "A Source", url: "https://example.org/a", ...over }) as WikiReference;

function checked(slug: string, problems: string[] = [], over: Partial<Checked> = {}): Checked {
  return {
    entry: { slug, summary: "A summary comfortably past the forty character minimum.", references: [ref()] },
    problems,
    references: [ref()],
    facts: [],
    ...over,
  } as Checked;
}

function fakeClient() {
  const calls: { sql: string; params: unknown[] }[] = [];
  const client: ApplyClient = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql.startsWith("select id from entities")) return { rowCount: 1, rows: [{ id: 7 }] };
      return { rowCount: 1, rows: [] };
    },
  };
  const updates = () => calls.filter((c) => c.sql.startsWith("update entities"));
  const ledger = () => calls.filter((c) => c.sql.startsWith("insert into decision_ledger"));
  return { client, calls, updates, ledger };
}

const originalExitCode = process.exitCode;
afterEach(() => {
  process.exitCode = originalExitCode;
});

describe("scripts/hydrate.ts apply path", () => {
  it("passes its OWN verdicts to the gate: a blocked entry is never written", async () => {
    const f = fakeClient();
    const summary = await writeChecked(f.client, [
      checked("good-one"),
      checked("blocked-one", ["summary too short (<40 chars)"]),
      checked("good-two"),
    ]);
    const slugs = f.updates().map((c) => c.params.find((p) => typeof p === "string" && p.startsWith("good")) ?? null);
    expect(summary.updated).toBe(2);
    expect(summary.skipped).toEqual(["blocked-one"]);
    expect(slugs.filter(Boolean)).toHaveLength(2);
    // The decisive assertion: the blocked slug appears in no statement at all.
    expect(JSON.stringify(f.calls)).not.toContain("blocked-one");
  });

  it("writes nothing when every entry is blocked", async () => {
    const f = fakeClient();
    const summary = await writeChecked(f.client, [checked("a", ["p"]), checked("b", ["p"])]);
    expect(f.calls).toEqual([]);
    expect(summary.updated).toBe(0);
  });

  it("sets a non-zero exit code when anything was skipped", async () => {
    process.exitCode = 0;
    const f = fakeClient();
    await writeChecked(f.client, [checked("ok"), checked("bad", ["p"])]);
    expect(process.exitCode).toBe(1);
  });

  it("leaves the exit code alone when every entry was written", async () => {
    process.exitCode = 0;
    const f = fakeClient();
    await writeChecked(f.client, [checked("ok"), checked("fine")]);
    expect(process.exitCode).toBe(0);
  });

  it("ledgers once per written entry, with the reference and image counts", async () => {
    const f = fakeClient();
    await writeChecked(f.client, [checked("a", [], { references: [ref(), ref({ url: "https://example.org/b" })] })]);
    expect(f.ledger()).toHaveLength(1);
    expect(f.ledger()[0]?.params[2]).toBe("hydrated: 2 refs, 0 image(s)");
    expect(f.ledger()[0]?.params[3]).toBe("mani:hydrate");
  });
});

describe("buildWriteFor", () => {
  it("writes the CHECKED references, not the raw ones off the entry", () => {
    // The entry carries a malformed reference the gate stripped out. If the
    // build read entry.references instead of the checked list, the malformed
    // one would be stored.
    const c = checked("a", [], {
      entry: {
        slug: "a",
        summary: "A summary comfortably past the forty character minimum.",
        references: [ref({ title: "KEPT" }), { kind: "web", title: "", url: "https://example.org/x" } as WikiReference],
      },
      references: [ref({ title: "KEPT" })],
    } as Partial<Checked>);
    const built = buildWriteFor(c);
    const json = JSON.stringify(built.statement.params);
    expect(json).toContain("KEPT");
    expect(json).not.toContain("example.org/x");
  });

  it("carries the facts through, with their as-of and source", () => {
    const c = checked("a", [], {
      facts: [{ label: "Born", value: "1912", asOf: "2026-12-13", sourceUrl: "https://example.org/f" }],
    } as Partial<Checked>);
    const json = JSON.stringify(buildWriteFor(c).statement.params);
    expect(json).toContain("Born");
    expect(json).toContain("1912");
    expect(json).toContain("2026-12-13");
    expect(json).toContain("https://example.org/f");
  });

  it("reports hasImage only when a reviewed image survived the gallery review", () => {
    expect(buildWriteFor(checked("a")).hasImage).toBe(false);
  });

  it("CONTROL the reason counts the checked references", () => {
    expect(buildWriteFor(checked("a")).ledgerReason).toBe("hydrated: 1 refs, 0 image(s)");
    expect(buildWriteFor(checked("a", [], { references: [] } as Partial<Checked>)).ledgerReason).toBe(
      "hydrated: 0 refs, 0 image(s)",
    );
  });
});

describe("a lead image's intrinsic size survives the gallery review", () => {
  // reviewGallery dropped width and height TWICE: once building the MediaRecord it
  // validates, and again mapping the approved record back to a GalleryImage. The
  // manifest files carried the numbers, MediaRecord had always declared them, and
  // the database column existed - and every image still reached the row with no
  // size, so the hero treated a 149px portrait exactly like a 4000px photograph.
  // This drives the REAL reviewGallery, so a regression at either end fails here.
  const image = {
    url: "https://upload.wikimedia.org/wikipedia/commons/1/12/Hero_Fixture.jpg",
    source_url: "https://commons.wikimedia.org/wiki/File:Hero_Fixture.jpg",
    alt: "A described photograph of the fixture subject standing outdoors.",
    caption: "A described photograph of the fixture subject standing outdoors.",
    license: "cc-by-4.0",
    attribution: "A Named Photographer",
    sha1: "a".repeat(40),
    retrieval_date: "2026-12-01",
  };

  const withGallery = (gallery: unknown[]) => checked("sized", [], {
    entry: {
      slug: "sized",
      summary: "A summary comfortably past the forty character minimum.",
      references: [ref()],
      gallery,
    },
  } as Partial<Checked>);

  it("carries width and height from the manifest into the UPDATE", () => {
    const built = buildWriteFor(withGallery([{ ...image, width: 1280, height: 960 }]));
    expect(built.hasImage).toBe(true);
    const pairs: Record<string, unknown> = {};
    for (const m of built.statement.sql.matchAll(/(\w+)\s*=\s*\$(\d+)/g)) {
      pairs[m[1]!] = built.statement.params[Number(m[2]) - 1];
    }
    expect(pairs.media_width).toBe(1280);
    expect(pairs.media_height).toBe(960);
  });

  it("CONTROL a gallery with no size still publishes, writing no size of its own", () => {
    // The control that matters: the size is an addition, not a new requirement.
    // If this row ever fails, the change has started rejecting good images.
    const built = buildWriteFor(withGallery([image]));
    expect(built.hasImage).toBe(true);
    expect(built.statement.sql).toContain("media_url");
    // Both columns are named, but only to clear a size belonging to a DIFFERENT
    // image; no dimension value is written and the same image keeps whatever a
    // backfill resolved. See hydrate-statement.test.ts for the guard itself.
    expect(built.statement.sql).toContain("else entities.media_width end");
    expect(built.statement.sql).toContain("else entities.media_height end");
    const pairs: Record<string, unknown> = {};
    for (const m of built.statement.sql.matchAll(/(\w+)\s*=\s*\$(\d+)/g)) {
      pairs[m[1]!] = built.statement.params[Number(m[2]) - 1];
    }
    expect(pairs.media_width).toBeUndefined();
    expect(pairs.media_height).toBeUndefined();
  });
});
