// Three images on /node/manchester-town-hall shipped with MediaWiki template CSS
// as both their alt text and their caption. A fetch-and-parse sweep of the same
// pages reported every gallery clean; only real Chrome found it. These assert
// the repair, which runs over rows that are ALREADY live and so cannot go back
// through the manifest gate.
import { describe, expect, it } from "vitest";
import { cleanGallery, titleFromUrl } from "../../../scripts/hydrate/clean-gallery-text.mjs";

const CSS = "TOWN HALL .mw-parser-output .messagebox{margin:4px 0;width:auto;border-collapse:collapse}";
const url = (f: string) => `https://upload.wikimedia.org/wikipedia/commons/a/ab/${f}`;

describe("titleFromUrl", () => {
  it("reads the file's own Commons title, underscores and extension gone", () => {
    expect(titleFromUrl(url("Manchester_City_Hall_Banqueting_Room.jpg"))).toBe("Manchester City Hall Banqueting Room");
  });

  it("decodes a percent-escaped title", () => {
    expect(titleFromUrl(url("Anthony_Burgess_%28cropped%29.jpg"))).toBe("Anthony Burgess (cropped)");
  });

  it("gives nothing for a url with no usable file name", () => {
    expect(titleFromUrl("https://upload.wikimedia.org/")).toBe("");
    expect(titleFromUrl("")).toBe("");
    expect(titleFromUrl(undefined as never)).toBe("");
  });
});

describe("cleanGallery", () => {
  const dirty = { url: url("Manchester_City_Hall_Banqueting_Room.jpg"), alt: CSS, caption: CSS };
  const clean = { url: url("Manchester_Town_Hall_from_Lloyd_St.jpg"), alt: "Manchester Town Hall seen from Lloyd Street.", caption: "Manchester Town Hall" };

  it("leaves a clean gallery untouched and reports no change", () => {
    const out = cleanGallery([clean]);
    expect(out.changed).toBe(0);
    expect(out.gallery).toEqual([clean]);
  });

  it("replaces markup alt and caption with the file's own title", () => {
    const out = cleanGallery([dirty]);
    expect(out.changed).toBe(2);
    expect(out.gallery[0]?.alt).toBe("Manchester City Hall Banqueting Room");
    expect(out.gallery[0]?.caption).toBe("Manchester City Hall Banqueting Room");
  });

  // The defect was three images sharing one alt string. Stripping the CSS left
  // "TOWN HALL" on all three, which is clean and still wrong: the file title is
  // what distinguishes them.
  it("gives each contaminated image a different alt, not one shared string", () => {
    const out = cleanGallery([
      { ...dirty, url: url("Manchester_City_Hall_Banqueting_Room.jpg") },
      { ...dirty, url: url("Manchester_City_Hall_Conference_Hall.jpg") },
      { ...dirty, url: url("Manchester_City_Hall_Corridor.jpg") },
    ]);
    const alts = out.gallery.map((g) => g.alt);
    expect(new Set(alts).size).toBe(3);
    expect(alts).not.toContain("TOWN HALL");
  });

  it("drops an image whose alt is markup and whose file name says nothing", () => {
    const out = cleanGallery([{ url: "https://upload.wikimedia.org/x/a.jpg", alt: CSS, caption: CSS }]);
    expect(out.gallery).toEqual([]);
    expect(out.dropped).toEqual(["https://upload.wikimedia.org/x/a.jpg"]);
  });

  it("keeps the order of the gallery, lead first", () => {
    const out = cleanGallery([clean, dirty]);
    expect(out.gallery[0]?.url).toBe(clean.url);
    expect(out.gallery[1]?.url).toBe(dirty.url);
  });

  it("handles a gallery stored as a JSON string, and a missing one", () => {
    expect(cleanGallery(JSON.stringify([clean])).gallery).toEqual([clean]);
    expect(cleanGallery(null).gallery).toEqual([]);
    expect(cleanGallery(undefined).changed).toBe(0);
  });
});
