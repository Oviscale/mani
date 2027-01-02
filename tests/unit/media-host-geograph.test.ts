// geograph.org.uk was on the trusted-media-host allowlist and cannot serve an
// image. Measured on 2027-01-01: https://www.geograph.org.uk/stamp.php?id=2461111
// answers HTTP 403, and https://www.geograph.org.uk/photo/2461111.jpg answers 200
// with content-type text/html. So a record naming that host passed the host check
// and would have published a URL that serves a web page where a photograph belongs.
//
// Geograph's photographs DO reach this project, and always have: a large share of
// them are mirrored on Wikimedia Commons under filenames ending
// "- geograph.org.uk - <id>.jpg", keeping the photographer and the CC BY-SA 2.0
// licence. Five such files were already live when this was written, every one of
// them on upload.wikimedia.org. Nothing in the database used a geograph.org.uk
// host, so removing the two entries took nothing away.
import { describe, expect, it } from "vitest";
import { TRUSTED_MEDIA_HOSTS, validateManifest } from "@/lib/content/media-manifest";

const record = (url: string) => ({
  id: "probe", subject: "Probe Church", category: "Community Groups",
  image_url: url,
  source_url: "https://commons.wikimedia.org/wiki/File:Probe.jpg",
  licence: "cc-by-sa-2.0", author: "N Chadwick", attribution: "N Chadwick",
  caption: "The church from the pavement opposite",
  alt: "A brick church seen from the pavement opposite",
  checksum: { algorithm: "sha1" as const, value: "a".repeat(40) },
  retrieval_date: "2027-01-01",
});

describe("the trusted media hosts", () => {
  it("does not trust geograph.org.uk, which serves HTML and 403s, not images", () => {
    expect(TRUSTED_MEDIA_HOSTS.has("geograph.org.uk")).toBe(false);
    expect(TRUSTED_MEDIA_HOSTS.has("www.geograph.org.uk")).toBe(false);
  });

  it("refuses a manifest record whose url is on a geograph.org.uk host", () => {
    for (const url of [
      "https://www.geograph.org.uk/photo/2461111.jpg",
      "https://geograph.org.uk/photo/2461111.jpg",
    ]) {
      // Quarantined rather than invalid since 2 January 2027: the host rule is now
      // decided per licence in approvalReasons, not in the URL shape. This record
      // declares a FREE licence, so the trusted-host rule is the one that applies
      // and it still refuses. Were it declared as "attributed" instead, it would
      // be refused by the other rule, because the image host would not match the
      // cited source page.
      const out = validateManifest([record(url)]);
      expect(out.approved).toHaveLength(0);
      expect(out.quarantined).toHaveLength(1);
      expect(out.quarantined.flatMap((q) => q.reasons).join(" ")).toContain("trusted media host");
    }
  });

  // The positive control: the route Geograph photographs actually take into this
  // project must still work, or the test above would pass by banning everything.
  it("still approves the Commons mirror of a Geograph photograph", () => {
    const out = validateManifest([record(
      "https://upload.wikimedia.org/wikipedia/commons/c/c3/Philips_High_School_-_geograph.org.uk_-_2148128.jpg",
    )]);
    expect(out.invalid).toHaveLength(0);
    expect(out.approved).toHaveLength(1);
    expect(out.approved[0]?.attribution_line).toContain("N Chadwick");
  });
});
