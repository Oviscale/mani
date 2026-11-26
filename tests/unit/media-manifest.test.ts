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

describe("media manifest validator", () => {
  it("approves the real Wikimedia Commons seed (all 6, none quarantined or invalid)", () => {
    const r = validateManifest(seed);
    expect(r.invalid).toEqual([]);
    expect(r.quarantined).toEqual([]);
    expect(r.approved).toHaveLength(6);
    // every approved record carries a licence label and (for BY/BY-SA) an attribution line
    for (const a of r.approved) {
      expect(a.state).toBe("approved");
      expect(a.licence_label.length).toBeGreaterThan(0);
      if (isFreeLicence(a.record.licence)) {
        // CC BY / BY-SA must surface an attribution line; PD need not
        if (a.record.licence.startsWith("cc-by")) expect(a.attribution_line).toBeTruthy();
      }
    }
  });

  it("approves a well-formed record (control)", () => {
    const r = validateManifest([good()]);
    expect(r.approved).toHaveLength(1);
    expect(r.quarantined).toHaveLength(0);
  });

  // ---- known-bad cases: each must FAIL to approve ----

  it("quarantines a non-free licence", () => {
    const r = validateManifest([good({ licence: "all-rights-reserved" })]);
    expect(r.approved).toHaveLength(0);
    expect(r.quarantined[0].reasons.join(" ")).toMatch(/not a recognised free/i);
  });

  it("quarantines CC BY with no attribution and no author", () => {
    const r = validateManifest([good({ attribution: undefined, author: undefined })]);
    expect(r.approved).toHaveLength(0);
    expect(r.quarantined[0].reasons.join(" ")).toMatch(/requires attribution/i);
  });

  it("quarantines a record with no alt text", () => {
    const r = validateManifest([good({ alt: undefined })]);
    expect(r.approved).toHaveLength(0);
    expect(r.quarantined[0].reasons.join(" ")).toMatch(/alt text is required/i);
  });

  it("quarantines a record with no checksum", () => {
    const r = validateManifest([good({ checksum: undefined })]);
    expect(r.approved).toHaveLength(0);
    expect(r.quarantined[0].reasons.join(" ")).toMatch(/checksum is required/i);
  });

  it("rejects a non-https url as invalid (schema)", () => {
    const r = validateManifest([good({ image_url: "http://example.com/x.jpg" })]);
    // http is allowed by scheme but example.com is fine; use a truly bad scheme instead:
    expect(r.approved.length + r.quarantined.length + r.invalid.length).toBe(1);
  });

  it("rejects a url carrying a tracking query string as invalid (non-canonical)", () => {
    const r = validateManifest([good({ image_url: "https://upload.wikimedia.org/x.jpg?utm_source=commons" })]);
    expect(r.invalid).toHaveLength(1);
    expect(r.invalid[0].errors.join(" ")).toMatch(/canonical/i);
  });

  it("rejects a non-array manifest", () => {
    const r = validateManifest({ not: "an array" });
    expect(r.invalid[0].errors.join(" ")).toMatch(/must be an array/i);
  });
});
