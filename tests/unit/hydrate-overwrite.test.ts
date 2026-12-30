// The guard that stops a hydration pass downgrading a row it was meant to enrich.
//
// Every case here is a row measured in production on 30 December 2026, not an
// invented shape: 179 nodes held an approved image, 54 a gallery, 60 a summary over
// 600 characters and 51 more than one reference, and the pass as written would have
// replaced all of them.
//
// Each test states the numbers as literals rather than importing them, because a
// test that reads the value it pins cannot fail when that value changes.
import { describe, expect, it } from "vitest";
import { imageWriteVerdict, textWriteVerdict } from "@/lib/content/hydrate-overwrite.ts";

describe("textWriteVerdict", () => {
  it("refuses a summary shorter than the one already held", () => {
    const v = textWriteVerdict(
      { summary: "x".repeat(1400), references: [] },
      { summary: "y".repeat(900), references: [] },
    );
    expect(v.write).toBe(false);
    expect(v.reason).toBe("existing summary is longer (1400c held, 900c offered)");
  });

  it("allows a summary longer than the one already held", () => {
    expect(textWriteVerdict(
      { summary: "x".repeat(62), references: [] },
      { summary: "y".repeat(1200), references: [] },
    )).toEqual({ write: true, reason: null });
  });

  it("refuses a summary ONE character shorter, with no slack", () => {
    // The boundary, not a comfortable gap. Two mutations - a 100-character
    // allowance and a 20 per cent allowance - both survived the whole suite
    // because every other case here differs by hundreds of characters.
    const v = textWriteVerdict(
      { summary: "x".repeat(901), references: [] },
      { summary: "y".repeat(900), references: [] },
    );
    expect(v.write).toBe(false);
    expect(v.reason).toBe("existing summary is longer (901c held, 900c offered)");
  });

  it("refuses a reference list ONE source shorter, with no slack", () => {
    expect(textWriteVerdict(
      { summary: "same", references: [{ url: "https://a/1" }, { url: "https://a/2" }] },
      { summary: "same", references: [{ url: "https://a/1" }] },
    ).write).toBe(false);
  });

  it("allows an identical rewrite, so a re-run is not blocked", () => {
    const same = "y".repeat(900);
    expect(textWriteVerdict({ summary: same, references: [1] }, { summary: same, references: [1] }).write).toBe(true);
  });

  it("measures the summary after trimming, so whitespace cannot buy length", () => {
    const v = textWriteVerdict(
      { summary: `${"x".repeat(100)}          `, references: [] },
      { summary: `   ${"y".repeat(100)}   `, references: [] },
    );
    expect(v.write).toBe(true);
  });

  it("counts DISTINCT sources, so one URL repeated three times is one reference", () => {
    const v = textWriteVerdict(
      { summary: "short", references: [{ url: "a" }, { url: "b" }, { url: "c" }] },
      { summary: "a much longer summary than before", references: [{ url: "a" }, { url: "a" }, { url: "a" }] },
    );
    expect(v.write).toBe(false);
    expect(v.reason).toBe("existing reference list cites more sources (3 held, 1 offered)");
  });

  it("refuses a shorter reference list even when the summary grows", () => {
    const v = textWriteVerdict(
      { summary: "short", references: [{ url: "a" }, { url: "b" }, { url: "c" }] },
      { summary: "a much longer summary than before", references: [{ url: "a" }] },
    );
    expect(v.write).toBe(false);
    expect(v.reason).toBe("existing reference list cites more sources (3 held, 1 offered)");
  });

  it("treats a null summary and a null reference list as nothing held", () => {
    expect(textWriteVerdict({ summary: null, references: null }, { summary: "new text", references: [] }).write).toBe(true);
  });

  it("treats a non-array references_json as nothing held rather than throwing", () => {
    expect(textWriteVerdict({ summary: null, references: { nope: true } }, { summary: "new", references: [] }).write).toBe(true);
  });
});

describe("imageWriteVerdict", () => {
  it("refuses a different image when the row already holds an approved one", () => {
    const v = imageWriteVerdict(
      { media_url: "https://upload.wikimedia.org/held.jpg", media_state: "approved", gallery: [{ url: "https://upload.wikimedia.org/held.jpg" }] },
      { url: "https://upload.wikimedia.org/offered.jpg" },
    );
    expect(v.write).toBe(false);
    expect(v.reason).toBe("already holds an approved image (https://upload.wikimedia.org/held.jpg)");
  });

  it("allows the same image again, so a re-run is not blocked", () => {
    const url = "https://upload.wikimedia.org/held.jpg";
    expect(imageWriteVerdict({ media_url: url, media_state: "approved", gallery: [{ url }] }, { url }).write).toBe(true);
  });

  it("allows an image into a row that holds none", () => {
    expect(imageWriteVerdict({ media_url: null, media_state: null, gallery: null }, { url: "https://upload.wikimedia.org/new.jpg" }))
      .toEqual({ write: true, reason: null });
  });

  it("refuses on a gallery alone, when the held image was never approved", () => {
    const v = imageWriteVerdict(
      { media_url: "https://upload.wikimedia.org/held.jpg", media_state: "pending", gallery: [{ url: "a" }, { url: "b" }] },
      { url: "https://upload.wikimedia.org/offered.jpg" },
    );
    expect(v.write).toBe(false);
    expect(v.reason).toBe("already holds a gallery of 2; a write would reduce it to one");
  });

  it("refuses the SAME image when the row holds a gallery of more than one", () => {
    // hydrate-image.ts replaces the gallery with a one-item array, so an identical
    // lead image still costs the row every other picture in it.
    const url = "https://upload.wikimedia.org/held.jpg";
    expect(imageWriteVerdict({ media_url: url, media_state: "approved", gallery: [1, 2, 3, 4, 5] }, { url }).write).toBe(false);
  });

  it("protects a gallery on a row whose lead image is empty", () => {
    expect(imageWriteVerdict({ media_url: "", media_state: null, gallery: [{ url: "a" }, { url: "b" }] }, { url: "https://x/c.jpg" }).write).toBe(false);
  });

  it("is not switched off by a capitalised media_state", () => {
    expect(imageWriteVerdict({ media_url: "https://x/held.jpg", media_state: "Approved", gallery: [] }, { url: "https://x/new.jpg" }).write).toBe(false);
  });

  it("counts a gallery that arrives as a JSON string rather than an array", () => {
    expect(imageWriteVerdict({ media_url: "https://x/held.jpg", media_state: "pending", gallery: "[1,2,3]" }, { url: "https://x/new.jpg" }).write).toBe(false);
  });

  it("allows a replacement when the held image is neither approved nor in a gallery", () => {
    expect(imageWriteVerdict(
      { media_url: "https://upload.wikimedia.org/held.jpg", media_state: "rejected", gallery: [] },
      { url: "https://upload.wikimedia.org/offered.jpg" },
    ).write).toBe(true);
  });

  it("compares the WHOLE url, not just the file name", () => {
    // Two different files can share a name. Comparing only the last path segment
    // let a different picture through as "the same image" and survived the suite.
    expect(imageWriteVerdict(
      { media_url: "https://upload.wikimedia.org/wikipedia/commons/a/a1/View.jpg", media_state: "approved", gallery: [] },
      { url: "https://upload.wikimedia.org/wikipedia/commons/9/9z/View.jpg" },
    ).write).toBe(false);
  });

  it("ignores surrounding whitespace when comparing URLs", () => {
    expect(imageWriteVerdict(
      { media_url: "  https://upload.wikimedia.org/held.jpg  ", media_state: "approved", gallery: [] },
      { url: "https://upload.wikimedia.org/held.jpg" },
    ).write).toBe(true);
  });
});

describe("control rows: each verdict must be able to say no", () => {
  // If either of these ever passes, the guard above is decorative and the apply
  // loop is writing whatever it is handed.
  it("the text guard refuses the exact production shape it was written for", () => {
    expect(textWriteVerdict(
      { summary: "a".repeat(612), references: [{ url: "1" }, { url: "2" }] },
      { summary: "b".repeat(480), references: [{ url: "1" }] },
    ).write).toBe(false);
  });

  it("the image guard refuses the exact production shape it was written for", () => {
    expect(imageWriteVerdict(
      { media_url: "https://upload.wikimedia.org/approved.jpg", media_state: "approved", gallery: [{ url: "https://upload.wikimedia.org/approved.jpg" }] },
      { url: "https://upload.wikimedia.org/wikipedia-alphabetical-first.jpg" },
    ).write).toBe(false);
  });
});
