// A citation is a page address, not a byte stream. The no-query rule belongs on
// the IMAGE url, whose bytes are hashed and must have one stable address; a
// content-management system that addresses its own articles as "?p=7146" is
// citable, and refusing it refuses the source rather than the image.
//
// Measured 2 January 2027: three images verified by hand against racearchive.org.uk,
// mmu.ac.uk and library.chethams.com were all held back for this reason alone,
// with nothing wrong with the image, the licence or the credit.
import { describe, expect, it } from "vitest";
import { validateManifest } from "@/lib/content/media-manifest";

const base = {
  id: "robert-rose-hero",
  subject: "Robert Rose",
  category: "People",
  alt: "A typeset banner reading Robert Rose, the Bard of Colour.",
  caption: "Banner from Chetham's Library's article on Robert Rose.",
  checksum: { algorithm: "sha1" as const, value: "a".repeat(40) },
  retrieval_date: "2027-01-02",
  licence: "attributed",
  attribution: "Chetham's Library",
};

describe("a cited page may carry a query string", () => {
  it("approves an image whose source_url addresses the article by query", () => {
    const r = validateManifest([
      {
        ...base,
        image_url: "https://library.chethams.com/app/uploads/sites/3/2018/10/bard_colour-570x195.jpg",
        source_url: "https://library.chethams.com/?p=4874",
      },
    ]);
    expect(r.invalid).toEqual([]);
    expect(r.quarantined).toEqual([]);
    expect(r.approved.map((a) => a.record.id)).toEqual(["robert-rose-hero"]);
  });

  it("approves a cited page with a section fragment", () => {
    const r = validateManifest([
      {
        ...base,
        image_url: "https://library.chethams.com/app/uploads/sites/3/2018/10/bard_colour-570x195.jpg",
        source_url: "https://library.chethams.com/articles/rose#life",
      },
    ]);
    expect(r.approved).toHaveLength(1);
  });

  // The control: the rule moved, it was not deleted. The IMAGE url still has to
  // be one canonical address, because a query there selects a DIFFERENT derivative
  // (?itok=, ?width=) and the checksum would then describe bytes nobody can fetch
  // back.
  it("still refuses a query string on the image url itself", () => {
    const r = validateManifest([
      {
        ...base,
        image_url: "https://library.chethams.com/app/uploads/bard.jpg?itok=7Hq2",
        source_url: "https://library.chethams.com/?p=4874",
      },
    ]);
    expect(r.approved).toEqual([]);
    expect(JSON.stringify(r.invalid)).toMatch(/canonical/);
  });

  it("still refuses a source_url that is not https", () => {
    const r = validateManifest([
      {
        ...base,
        image_url: "https://library.chethams.com/app/uploads/bard.jpg",
        source_url: "http://library.chethams.com/?p=4874",
      },
    ]);
    expect(r.approved).toEqual([]);
  });

  it("still refuses a source_url carrying HTML-unsafe characters", () => {
    const r = validateManifest([
      {
        ...base,
        image_url: "https://library.chethams.com/app/uploads/bard.jpg",
        source_url: 'https://library.chethams.com/?p=4874"><script>',
      },
    ]);
    expect(r.approved).toEqual([]);
  });
});
