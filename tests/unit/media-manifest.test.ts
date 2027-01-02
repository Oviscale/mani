import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { validateManifest, isFreeLicence, type MediaRecord } from "@/lib/content/media-manifest";

const here = dirname(fileURLToPath(import.meta.url));
const seed = JSON.parse(
  readFileSync(join(here, "..", "..", "data", "manifests", "media.seed.json"), "utf8"),
) as unknown[];

/** A record that MUST approve, so each known-bad test changes exactly one thing. */
function good(over: Partial<MediaRecord> = {}): Record<string, unknown> {
  return {
    id: "ok-1",
    subject: "Test subject",
    category: "Places",
    image_url: "https://upload.wikimedia.org/wikipedia/commons/7/73/Example.jpg",
    source_url: "https://commons.wikimedia.org/wiki/File:Example.jpg",
    checksum: { algorithm: "sha1", value: "fff319a522ca2ec939cd31305dbb076013073107" },
    licence: "cc-by-sa-4.0",
    author: "A Photographer",
    caption: "A caption",
    alt: "A meaningful alt description of the image.",
    retrieval_date: "2026-11-26",
    ...over,
  };
}
const reasons = (r: ReturnType<typeof validateManifest>) => r.quarantined.flatMap((q) => q.reasons).join(" ");
const errors = (r: ReturnType<typeof validateManifest>) => r.invalid.flatMap((i) => i.errors).join(" ");

describe("media manifest validator", () => {
  it("approves the real Wikimedia Commons seed (all 6, none quarantined or invalid)", () => {
    const r = validateManifest(seed);
    expect(r.invalid).toEqual([]);
    expect(r.quarantined).toEqual([]);
    expect(r.approved).toHaveLength(6);
    for (const a of r.approved) {
      expect(a.state).toBe("approved");
      expect(a.licence_label.length).toBeGreaterThan(0);
      if (isFreeLicence(a.record.licence) && a.record.licence.startsWith("cc-by")) {
        expect(a.attribution_line).toBeTruthy();
      }
    }
  });

  it("approves a well-formed record (control)", () => {
    const r = validateManifest([good()]);
    expect(r.approved).toHaveLength(1);
    expect(r.quarantined.concat()).toHaveLength(0);
    expect(r.invalid).toHaveLength(0);
  });

  // ---- known-bad: quarantined (valid shape, fails an approval rule) ----

  it("approves CC BY-SA 3.0 Germany (a free CC port) with attribution", () => {
    const r = validateManifest([good({ licence: "cc-by-sa-3.0-de", attribution: "Arne Müseler" })]);
    expect(r.approved).toHaveLength(1);
    expect(r.approved[0]?.licence_label).toBe("CC BY-SA 3.0 DE");
    expect(r.approved[0]?.attribution_line).toBe("Arne Müseler · CC BY-SA 3.0 DE");
  });

  it("quarantines a non-free licence", () => {
    const r = validateManifest([good({ licence: "all-rights-reserved" })]);
    expect(r.approved).toHaveLength(0);
    expect(reasons(r)).toMatch(/not a recognised free/i);
  });

  it("quarantines CC BY with no attribution and no author", () => {
    const r = validateManifest([good({ attribution: undefined, author: undefined })]);
    expect(r.approved).toHaveLength(0);
    expect(reasons(r)).toMatch(/requires real attribution/i);
  });

  it("quarantines CC BY whose only author is a placeholder (Unknown author)", () => {
    const r = validateManifest([good({ attribution: undefined, author: "Unknown author" })]);
    expect(r.approved).toHaveLength(0);
    expect(reasons(r)).toMatch(/requires real attribution/i);
  });

  it("quarantines a record with no alt text", () => {
    const r = validateManifest([good({ alt: undefined })]);
    expect(r.approved).toHaveLength(0);
    expect(reasons(r)).toMatch(/alt text is required/i);
  });

  it("quarantines a record with no checksum", () => {
    const r = validateManifest([good({ checksum: undefined })]);
    expect(r.approved).toHaveLength(0);
    expect(reasons(r)).toMatch(/checksum is required/i);
  });

  it("quarantines a record with no retrieval_date", () => {
    const r = validateManifest([good({ retrieval_date: undefined })]);
    expect(r.approved).toHaveLength(0);
    expect(reasons(r)).toMatch(/retrieval_date is required/i);
  });

  // ---- known-bad: invalid (fails the schema shape itself) ----

  it("rejects a plain http url as invalid (https required)", () => {
    const r = validateManifest([good({ image_url: "http://upload.wikimedia.org/x.jpg" })]);
    expect(r.approved).toHaveLength(0);
    expect(errors(r)).toMatch(/https/i);
  });

  it("rejects a javascript: url as invalid", () => {
    const r = validateManifest([good({ image_url: "javascript:alert(1)" })]);
    expect(r.invalid).toHaveLength(1);
  });

  it("rejects a data: url as invalid", () => {
    const r = validateManifest([good({ image_url: "data:image/png;base64,AAAA" })]);
    expect(r.invalid).toHaveLength(1);
  });

  // The host rule moved from the URL shape to the approval rules on 2 January
  // 2027, because it is now decided per licence: a free-licence image must still
  // come from a trusted media host, while one used with attribution must come
  // from the page it cites. The refusal is therefore a QUARANTINE with a reason
  // rather than a parse error, and what matters is unchanged - it does not
  // publish, and the reason says why.
  it("refuses a free-licence url on an untrusted host", () => {
    const r = validateManifest([good({ image_url: "https://evil.example.com/fake.jpg" })]);
    expect(r.approved).toHaveLength(0);
    expect(r.quarantined).toHaveLength(1);
    expect(r.quarantined.flatMap((q) => q.reasons).join(" ")).toMatch(/trusted media host/i);
  });

  it("rejects a url carrying a tracking query string as invalid (non-canonical)", () => {
    const r = validateManifest([good({ image_url: "https://upload.wikimedia.org/x.jpg?utm_source=commons" })]);
    expect(r.invalid).toHaveLength(1);
    expect(errors(r)).toMatch(/canonical/i);
  });

  it("rejects a wrong-length sha256 checksum as invalid", () => {
    const r = validateManifest([good({ checksum: { algorithm: "sha256", value: "0" } })]);
    expect(r.invalid).toHaveLength(1);
    expect(errors(r)).toMatch(/length must match/i);
  });

  it("rejects HTML in the attribution as invalid", () => {
    const r = validateManifest([good({ attribution: "<img src=x onerror=alert(1)>" })]);
    expect(r.invalid).toHaveLength(1);
    expect(errors(r)).toMatch(/must not contain HTML/i);
  });

  it("rejects a malformed/future retrieval_date as invalid", () => {
    expect(validateManifest([good({ retrieval_date: "2026-13-45" })]).invalid).toHaveLength(1);
    expect(validateManifest([good({ retrieval_date: "2099-01-01" })]).invalid).toHaveLength(1);
  });

  it("rejects a non-array manifest", () => {
    const r = validateManifest({ not: "an array" });
    expect(errors(r)).toMatch(/must be an array/i);
  });

  it("never auto-publishes: a batch of only bad records yields zero approved", () => {
    const r = validateManifest([
      good({ licence: "all-rights-reserved" }),
      good({ alt: undefined }),
      good({ image_url: "https://evil.example.com/x.jpg" }),
    ]);
    expect(r.approved).toHaveLength(0);
  });
});
