// Images from outside Wikimedia, used with attribution and a citation to the page
// they came from.
//
// Until 2 January 2027 the manifest would publish an image only from
// upload.wikimedia.org, commons.wikimedia.org or en.wikipedia.org, and only under
// one of nine free licences. Measured that day: 50 of 270 entities had no image at
// all, and the image builder's own reasons were "the article has no free lead
// image" for 87 and "licence is not one the validator accepts" for 17. A Manchester
// community organisation that has never been photographed by a Commons contributor
// could never have a picture, however well attributed.
//
// So there is now an "attributed" class, which is how Wikipedia itself handles
// material it cannot get freely: the image is used WITH a credit and a citation to
// the source, not silently. It carries two requirements that the free licences do
// not, and both are tested here:
//
//   1. A real attribution or author. No placeholder, no blank.
//   2. The image must come from the page it cites — its host must match the
//      source_url's host, or be a subdomain of it.
//
// The second is what replaces the host whitelist. The whitelist existed to stop a
// model inventing an image URL; requiring the image to sit on the host of the page
// that is cited alongside it does the same job without limiting the project to
// three Wikimedia domains, because the citation is itself rendered and checkable.
import { describe, expect, it } from "vitest";
import { validateManifest } from "../../src/lib/content/media-manifest";

const base = {
  id: "r1",
  subject: "kath-locke-centre",
  category: "Political & Community Leaders",
  caption: "The Kath Locke Centre on Moss Lane East",
  alt: "A two-storey brick health and community centre with a sign reading Kath Locke Centre",
  checksum: { algorithm: "sha1" as const, value: "a".repeat(40) },
  retrieval_date: "2027-01-02",
};

const attributed = (over: Record<string, unknown> = {}) => [{
  ...base,
  image_url: "https://www.manchester.gov.uk/images/kath-locke-centre.jpg",
  source_url: "https://www.manchester.gov.uk/info/200074/kath-locke-centre",
  licence: "attributed",
  author: "Manchester City Council",
  ...over,
}];

describe("the attributed licence class", () => {
  it("publishes an image from outside Wikimedia when it is credited and cited", () => {
    const out = validateManifest(attributed());
    expect(out.invalid).toEqual([]);
    expect(out.quarantined.map((q) => q.reasons)).toEqual([]);
    expect(out.approved).toHaveLength(1);
    expect(out.approved[0]?.attribution_line).toContain("Manchester City Council");
  });

  it("names the licence in the rendered credit rather than leaving it blank", () => {
    const out = validateManifest(attributed());
    expect(out.approved[0]?.licence_label).toBeTruthy();
    expect(out.approved[0]?.attribution_line).toBeTruthy();
  });

  it("refuses an attributed image with no real credit", () => {
    for (const over of [{ author: undefined }, { author: "Unknown" }, { author: "  " }]) {
      const out = validateManifest(attributed(over));
      const said = [...out.quarantined.flatMap((q) => q.reasons), ...out.invalid.flatMap((i) => i.errors)].join(" ");
      expect(out.approved).toHaveLength(0);
      // A blank author is refused by the schema and a placeholder one by the
      // approval rules, so the wording differs; what matters is that neither
      // publishes.
      expect(said).toMatch(/attribution|author/i);
    }
  });

  // The anti-invention control. A model that makes up an image URL will not also
  // happen to put it on the host of the page it cites.
  it("refuses an attributed image that does not come from the page it cites", () => {
    const out = validateManifest(attributed({
      image_url: "https://cdn.example.net/made-up/kath-locke-centre.jpg",
    }));
    expect(out.approved).toHaveLength(0);
    const said = out.quarantined.flatMap((q) => q.reasons).join(" ");
    expect(said).toMatch(/source/i);
  });

  it("accepts an image on a subdomain of the cited host", () => {
    const out = validateManifest(attributed({
      image_url: "https://media.manchester.gov.uk/images/kath-locke-centre.jpg",
    }));
    expect(out.approved).toHaveLength(1);
  });

  // Positive controls: the free-licence path must be exactly as it was, or these
  // tests would pass against a validator that had simply stopped checking hosts.
  it("still approves a Wikimedia image under a free licence", () => {
    const out = validateManifest([{
      ...base,
      image_url: "https://upload.wikimedia.org/wikipedia/commons/1/12/Example.jpg",
      source_url: "https://commons.wikimedia.org/wiki/File:Example.jpg",
      licence: "cc-by-sa-4.0",
      author: "A Photographer",
    }]);
    expect(out.approved).toHaveLength(1);
  });

  it("still refuses a free-licence image from a host it was not taken from", () => {
    const out = validateManifest([{
      ...base,
      image_url: "https://cdn.example.net/photo.jpg",
      source_url: "https://commons.wikimedia.org/wiki/File:Example.jpg",
      licence: "cc-by-sa-4.0",
      author: "A Photographer",
    }]);
    expect(out.approved).toHaveLength(0);
  });

  it("still refuses a licence it does not recognise", () => {
    const out = validateManifest(attributed({ licence: "all-rights-reserved" }));
    expect(out.approved).toHaveLength(0);
    const said = [...out.quarantined.flatMap((q) => q.reasons), ...out.invalid.flatMap((i) => i.errors)].join(" ");
    expect(said).toMatch(/licence/i);
  });

  // A source page on a council, charity or university site was previously rejected
  // outright, because source_url was held to the same three-host whitelist as the
  // image. That alone made the whole class impossible.
  it("accepts a council, charity or university page as the cited source", () => {
    for (const host of ["www.manchester.gov.uk", "register-of-charities.charitycommission.gov.uk", "www.library.manchester.ac.uk"]) {
      const out = validateManifest(attributed({
        image_url: `https://${host}/img/photo.jpg`,
        source_url: `https://${host}/page/about`,
      }));
      expect(out.invalid).toEqual([]);
      expect(out.approved).toHaveLength(1);
    }
  });
});
