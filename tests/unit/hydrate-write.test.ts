// What the guarded write actually sends to the database.
//
// The predecessor of this file pinned the SOURCE TEXT of two apply loops, and an
// adversarial sweep removed the guard ELEVEN ways with the whole suite green:
// `if (held && false)`, `if (false) continue`, a shadowing `const replace = true`,
// the held row read with the wrong parameter, the candidate passed where the held
// row belonged, the import swapped for a stub that always says yes. Source text
// proves three strings appear in order. It does not prove the block runs, that the
// verdict came from the real function, or what was handed to it.
//
// A fake client proves all three, because every statement is recorded.
import { describe, expect, it } from "vitest";
import {
  ENTITY_ID_SQL, HELD_MEDIA_SQL, HELD_TEXT_SQL, IMAGE_SQL, LEDGER_SQL, TEXT_SQL,
  writeImageRow, writeTextRow, type WriteClient,
} from "@/lib/content/hydrate-write";

function fake(held: Record<string, unknown> | null, opts: { missing?: boolean } = {}) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const client: WriteClient = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql === HELD_TEXT_SQL || sql === HELD_MEDIA_SQL) return { rowCount: held ? 1 : 0, rows: held ? [held] : [] };
      if (sql === ENTITY_ID_SQL) return { rowCount: 1, rows: [{ id: 42 }] };
      if (sql.startsWith("update entities")) return { rowCount: opts.missing ? 0 : 1, rows: [] };
      return { rowCount: 1, rows: [] };
    },
  };
  return {
    client, calls,
    updates: () => calls.filter((c) => c.sql.startsWith("update entities")),
    ledger: () => calls.filter((c) => c.sql === LEDGER_SQL),
    verbs: () => calls.map((c) => c.sql).filter((s) => s === "BEGIN" || s === "COMMIT" || s === "ROLLBACK"),
  };
}

const TEXT = { slug: "ada-lovelace", summary: "a".repeat(900), refs: [{ url: "https://a/1" }] };
const IMAGE = {
  slug: "ada-lovelace", url: "https://upload.wikimedia.org/new.jpg", caption: "A portrait",
  alt: "A portrait", attribution: "Someone", licence: "CC BY-SA 4.0", gallery: [{ url: "https://upload.wikimedia.org/new.jpg" }],
};

describe("writeTextRow", () => {
  it("issues no update at all when the held summary is longer", async () => {
    const f = fake({ summary: "b".repeat(1400), references_json: [] });
    const out = await writeTextRow(f.client, TEXT);
    expect(out.outcome).toBe("left-alone");
    expect(out.reason).toBe("existing summary is longer (1400c held, 900c offered)");
    expect(f.updates()).toHaveLength(0);
    expect(f.ledger()).toHaveLength(0);
    expect(f.verbs()).toEqual([]);
  });

  it("issues no update when the held list cites more distinct sources", async () => {
    const f = fake({ summary: "", references_json: [{ url: "https://a/1" }, { url: "https://a/2" }] });
    const out = await writeTextRow(f.client, TEXT);
    expect(out.outcome).toBe("left-alone");
    expect(f.updates()).toHaveLength(0);
  });

  it("reads the held row with the slug being written, not anything else", async () => {
    const f = fake({ summary: null, references_json: null });
    await writeTextRow(f.client, TEXT);
    const read = f.calls.find((c) => c.sql === HELD_TEXT_SQL);
    expect(read?.params).toEqual(["ada-lovelace"]);
  });

  it("reads before it opens the transaction, so a refusal needs no rollback", async () => {
    const f = fake({ summary: "b".repeat(1400), references_json: [] });
    await writeTextRow(f.client, TEXT);
    expect(f.calls.map((c) => c.sql)).toEqual([HELD_TEXT_SQL]);
  });

  it("writes, logs and commits when the row holds less", async () => {
    const f = fake({ summary: "short", references_json: [] });
    const out = await writeTextRow(f.client, TEXT);
    expect(out.outcome).toBe("updated");
    expect(f.updates()[0]?.sql).toBe(TEXT_SQL);
    expect(f.updates()[0]?.params[0]).toBe("ada-lovelace");
    expect(f.ledger()[0]?.params[1]).toBe("text hydrated: 900c summary, 1 ref(s)");
    expect(f.verbs()).toEqual(["BEGIN", "COMMIT"]);
  });

  it("writes into a row that does not exist yet as not-found, and rolls back", async () => {
    const f = fake(null, { missing: true });
    const out = await writeTextRow(f.client, TEXT);
    expect(out.outcome).toBe("not-found");
    expect(f.verbs()).toEqual(["BEGIN", "ROLLBACK"]);
  });

  it("--replace writes anyway and says in the ledger that it overrode the guard", async () => {
    const f = fake({ summary: "b".repeat(1400), references_json: [] });
    const out = await writeTextRow(f.client, TEXT, { replace: true });
    expect(out.outcome).toBe("updated");
    expect(String(f.ledger()[0]?.params[1])).toContain("text REPLACED on --replace (existing summary is longer");
  });
});

describe("writeImageRow", () => {
  it("issues no update when the row already holds a different approved image", async () => {
    const f = fake({ media_url: "https://upload.wikimedia.org/held.jpg", media_state: "approved", gallery: [] });
    const out = await writeImageRow(f.client, IMAGE);
    expect(out.outcome).toBe("left-alone");
    expect(f.updates()).toHaveLength(0);
  });

  it("issues no update when the row holds a gallery of more than one, EVEN for the same image", async () => {
    // hydrate-image.ts replaces the gallery with a one-item array, so an identical
    // lead image still costs the row four pictures.
    const url = IMAGE.url;
    const f = fake({ media_url: url, media_state: "approved", gallery: [1, 2, 3, 4, 5] });
    const out = await writeImageRow(f.client, IMAGE);
    expect(out.outcome).toBe("left-alone");
    expect(out.reason).toBe("already holds a gallery of 5; a write would reduce it to one");
    expect(f.updates()).toHaveLength(0);
  });

  it("protects a gallery attached to a row with no lead image", async () => {
    const f = fake({ media_url: null, media_state: null, gallery: [{ url: "a" }, { url: "b" }] });
    expect((await writeImageRow(f.client, IMAGE)).outcome).toBe("left-alone");
    expect(f.updates()).toHaveLength(0);
  });

  it("is not switched off by a capitalised media_state", async () => {
    const f = fake({ media_url: "https://upload.wikimedia.org/held.jpg", media_state: "Approved", gallery: [] });
    expect((await writeImageRow(f.client, IMAGE)).outcome).toBe("left-alone");
  });

  it("counts a gallery that arrives as a JSON string", async () => {
    const f = fake({ media_url: "https://upload.wikimedia.org/held.jpg", media_state: "pending", gallery: JSON.stringify([1, 2]) });
    expect((await writeImageRow(f.client, IMAGE)).outcome).toBe("left-alone");
  });

  it("takes the verdict on the HELD row, not on the candidate", async () => {
    // The mutation this catches passed the candidate's own values in place of the
    // held row's, which always reads as an empty row and always says write.
    const f = fake({ media_url: "https://upload.wikimedia.org/held.jpg", media_state: "approved", gallery: [] });
    await writeImageRow(f.client, IMAGE);
    const read = f.calls.find((c) => c.sql === HELD_MEDIA_SQL);
    expect(read).toBeDefined();
    expect(read?.params).toEqual(["ada-lovelace"]);
    expect(f.updates()).toHaveLength(0);
  });

  it("writes the image, the gallery and the ledger line into an empty row", async () => {
    const f = fake({ media_url: null, media_state: null, gallery: null });
    const out = await writeImageRow(f.client, IMAGE);
    expect(out.outcome).toBe("updated");
    expect(f.updates()[0]?.sql).toBe(IMAGE_SQL);
    expect(f.updates()[0]?.params[1]).toBe("https://upload.wikimedia.org/new.jpg");
    expect(f.ledger()[0]?.params[1]).toBe("image added: CC BY-SA 4.0");
    expect(f.verbs()).toEqual(["BEGIN", "COMMIT"]);
  });

  it("--replace writes anyway and records that it overrode the guard", async () => {
    const f = fake({ media_url: "https://upload.wikimedia.org/held.jpg", media_state: "approved", gallery: [] });
    const out = await writeImageRow(f.client, IMAGE, { replace: true });
    expect(out.outcome).toBe("updated");
    expect(String(f.ledger()[0]?.params[1])).toContain("image REPLACED on --replace (already holds an approved image");
  });

  it("--replace clears the previous image's intrinsic size instead of leaving it behind", async () => {
    // Found by adversarial review on 1 January 2027, AFTER the same defect was
    // fixed in buildHydrateStatement: this is the OTHER writer. `hydrate-image.ts
    // --apply --replace` puts a new media_url on a row whose media_width and
    // media_height were backfilled for the image that just went away, so heroFit
    // and CommonsImage size the new photograph from the old one's pixels.
    //
    // ImageRow carries no dimensions at all, so on this path the size is ALWAYS
    // unresolved and the only honest value behind a changed url is null.
    const f = fake({ media_url: "https://upload.wikimedia.org/held.jpg", media_state: "approved", gallery: [] });
    await writeImageRow(f.client, IMAGE, { replace: true });
    const sql = String(f.updates()[0]?.sql);
    for (const col of ["media_width", "media_height"] as const) {
      expect(sql, `${col} is not cleared when the url changes`).toContain(
        `${col} = case when entities.media_url is distinct from $2 then null else entities.${col} end`,
      );
    }
    // $2 is the url this statement writes, so the same image keeps whatever the
    // backfill resolved - the reason the columns were left unnamed originally.
    expect(f.updates()[0]?.params[1]).toBe(IMAGE.url);
  });

  it("CONTROL the same guard is on the ordinary add, not only on --replace", async () => {
    // One SQL constant serves both, so a guard that only appeared under --replace
    // would mean two statements and a path left unfixed.
    const f = fake({ media_url: null, media_state: null, gallery: null });
    await writeImageRow(f.client, IMAGE);
    expect(String(f.updates()[0]?.sql)).toContain("else entities.media_width end");
  });
});

describe("control: a guard that cannot refuse is not a guard", () => {
  it("the text path can say both yes and no to the same candidate", async () => {
    const rich = fake({ summary: "b".repeat(1400), references_json: [] });
    const thin = fake({ summary: "b", references_json: [] });
    await writeTextRow(rich.client, TEXT);
    await writeTextRow(thin.client, TEXT);
    expect([rich.updates().length, thin.updates().length]).toEqual([0, 1]);
  });

  it("the image path can say both yes and no to the same candidate", async () => {
    const held = fake({ media_url: "https://upload.wikimedia.org/other.jpg", media_state: "approved", gallery: [] });
    const empty = fake({ media_url: null, media_state: null, gallery: null });
    await writeImageRow(held.client, IMAGE);
    await writeImageRow(empty.client, IMAGE);
    expect([held.updates().length, empty.updates().length]).toEqual([0, 1]);
  });
});
