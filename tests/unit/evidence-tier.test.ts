import { describe, expect, it } from "vitest";
import {
  SUSPECTED_MIRRORS,
  distinctPages,
  evidenceTier,
  isWikimedia,
  mirrorKey,
} from "@/lib/content/evidence-tier";

const wiki = (t: string) => `https://en.wikipedia.org/wiki/${t}`;

describe("mirrorKey", () => {
  it("collapses every Wikimedia property to one key", () => {
    const keys = [
      wiki("Moss_Side"),
      "https://fr.wikipedia.org/wiki/Manchester",
      "https://en.m.wikipedia.org/wiki/Hulme",
      "https://commons.wikimedia.org/wiki/File:X.jpg",
      "https://www.wikidata.org/wiki/Q1",
      "https://en.wikisource.org/wiki/Y",
    ].map(mirrorKey);
    expect(new Set(keys).size).toBe(1);
    expect(keys[0]).toBe("wikimedia");
  });

  it("keeps separate publishers separate, including two reports by one paper", () => {
    const keys = [
      "https://www.manchestereveningnews.co.uk/news/a",
      "https://www.manchestereveningnews.co.uk/news/b",
      "https://racearchive.org.uk/x",
      "https://manchester.gov.uk/y",
    ].map(mirrorKey);
    expect(new Set(keys).size).toBe(4);
  });

  it("CONTROL does not collapse a host merely because it contains wiki", () => {
    expect(isWikimedia("https://wikiwand.com/en/Moss_Side")).toBe(false);
    expect(isWikimedia("https://en.wikipedia.org/wiki/Moss_Side")).toBe(true);
  });
});

describe("distinctPages", () => {
  it("counts five different Wikipedia articles as one source", () => {
    // The live defect: sourceKey() in reference-quality.ts is host+title, so
    // five articles on one host counted as five distinct sources.
    const pages = distinctPages([wiki("A"), wiki("B"), wiki("C"), wiki("D"), wiki("E")]);
    expect(pages.count).toBe(1);
    expect(pages.wikimedia).toBe(1);
  });

  it("counts one Wikipedia page plus four other publishers as five", () => {
    const pages = distinctPages([
      wiki("Kath_Locke"),
      "https://racearchive.org.uk/kath-locke",
      "https://manchester.gov.uk/kath-locke",
      "https://www.manchestereveningnews.co.uk/kath-locke",
      "https://heritagefund.org.uk/kath-locke",
    ]);
    expect(pages.count).toBe(5);
    expect(pages.wikimedia).toBe(1);
  });

  it("ignores the same page cited twice with different quotes", () => {
    const url = "https://racearchive.org.uk/kath-locke";
    expect(distinctPages([url, url, `${url}#section-2`]).count).toBe(1);
  });

  it("flags a suspected third-party mirror rather than silently counting or collapsing it", () => {
    const pages = distinctPages([wiki("Moss_Side"), "https://www.wikiwand.com/en/Moss_Side"]);
    expect(pages.count).toBe(2);
    expect(pages.suspectedMirrors).toEqual(["wikiwand.com"]);
  });

  it("CONTROL the suspected-mirror list is not empty, or the flag can never fire", () => {
    expect(SUSPECTED_MIRRORS.length).toBeGreaterThan(3);
  });

  it("discards anything that is not an http(s) URL", () => {
    expect(distinctPages(["not a url", "ftp://x/y", "", null, undefined]).count).toBe(0);
  });
});

describe("evidenceTier", () => {
  const five = [
    wiki("X"),
    "https://racearchive.org.uk/a",
    "https://manchester.gov.uk/b",
    "https://www.manchestereveningnews.co.uk/c",
    "https://heritagefund.org.uk/d",
  ];

  it("is 0 with no usable page", () => {
    expect(evidenceTier({ pages: [] })).toBe(0);
    expect(evidenceTier({ pages: ["not a url"] })).toBe(0);
  });

  it("is 1 at one or two pages", () => {
    expect(evidenceTier({ pages: five.slice(0, 1) })).toBe(1);
    expect(evidenceTier({ pages: five.slice(0, 2) })).toBe(1);
  });

  it("is 2 at three or four pages", () => {
    expect(evidenceTier({ pages: five.slice(0, 3) })).toBe(2);
    expect(evidenceTier({ pages: five.slice(0, 4) })).toBe(2);
  });

  it("is 3 at five pages with at most one Wikimedia and three cited in the body", () => {
    expect(evidenceTier({ pages: five, citedInBody: 3 })).toBe(3);
  });

  it("CONTROL five Wikipedia articles never reach tier 3", () => {
    const allWiki = ["A", "B", "C", "D", "E"].map(wiki);
    expect(evidenceTier({ pages: allWiki, citedInBody: 5 })).toBe(1);
  });

  it("CONTROL five pages with two Wikimedia properties do not reach tier 3", () => {
    const twoWiki = [wiki("A"), "https://www.wikidata.org/wiki/Q1", ...five.slice(1, 4)];
    expect(distinctPages(twoWiki).wikimedia).toBe(1);
    expect(evidenceTier({ pages: twoWiki, citedInBody: 3 })).toBe(2);
  });

  it("holds a five-page entry at tier 2 until three are cited in the body", () => {
    expect(evidenceTier({ pages: five, citedInBody: 0 })).toBe(2);
    expect(evidenceTier({ pages: five, citedInBody: 2 })).toBe(2);
    expect(evidenceTier({ pages: five, citedInBody: 3 })).toBe(3);
  });

  it("caps a borrowed-subject entry at tier 1 however many pages it has", () => {
    // The Kath Locke case: the entry's only page is about someone else.
    expect(evidenceTier({ pages: five, citedInBody: 5, borrowedSubject: true })).toBe(1);
  });
});
