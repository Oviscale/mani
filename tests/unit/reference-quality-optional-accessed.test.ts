// The accessed date is optional metadata, not a condition of being a source.
//
// It was briefly required (14 December 2026), which disqualified 389 of the 476
// references in data/manifests and made roughly 300 live pages read
// "0 distinct sources" while still listing real, titled, linked references.
// A reader can check a titled http(s) reference without knowing when someone
// last opened it, so the date is validated only when it is actually present.
//
// The standard is docs/design/HYDRATION-PLAN-GROKIPEDIA-PARITY.md, section 5.

import { describe, expect, it } from "vitest";
import {
  countDistinctSources,
  firstLinkableReference,
  firstWellFormedReference,
  isWellFormedReference,
  referenceProblem,
  sourceKey,
} from "@/lib/content/reference-quality";
import type { WikiReference } from "@/lib/graph/shape";

/** A good reference WITHOUT an accessed date, which is the shape most manifests hold. */
function undated(over: Partial<WikiReference> = {}): WikiReference {
  return { kind: "web", title: "A source", url: "https://example.org/a", publisher: "example.org", ...over } as WikiReference;
}

describe("an absent accessed date does not disqualify a reference", () => {
  it("accepts a reference with no accessed key at all", () => {
    expect(referenceProblem(undated())).toBeNull();
    expect(isWellFormedReference(undated())).toBe(true);
    expect(sourceKey(undated())).not.toBeNull();
  });

  it("accepts an explicitly null or empty accessed value", () => {
    for (const accessed of [null, undefined, "", "   "]) {
      expect(referenceProblem(undated({ accessed } as Partial<WikiReference>))).toBeNull();
    }
  });

  it("counts an undated reference as a distinct source", () => {
    expect(countDistinctSources([undated()]).distinct).toBe(1);
    expect(countDistinctSources([undated()]).malformed).toBe(0);
  });

  // CHANGED 2026-12-14: `{ url: null }` keeps the fixture's publisher and is now
  // a well-formed offline source, so firstWellFormedReference returns IT. The
  // page's evidence link uses firstLinkableReference, which skips it.
  it("returns an undated reference as the page's evidence link", () => {
    const good = undated({ title: "Good" });
    const offline = undated({ url: null } as Partial<WikiReference>);
    expect(firstWellFormedReference([offline, good])).toBe(offline);
    expect(firstLinkableReference([offline, good])).toBe(good);
  });

  // The live case that exposed this: one Wikipedia reference, titled and linked,
  // with no accessed date. It must read as one source, not zero.
  it("CONTROL the Alan Turing shape counts as one source", () => {
    const turing = { kind: "web", title: "Wikipedia: Alan Turing", url: "https://en.wikipedia.org/wiki/Alan_Turing" } as WikiReference;
    expect(countDistinctSources([turing])).toEqual({ distinct: 1, duplicates: 0, malformed: 0 });
  });
});

describe("a PRESENT accessed date is still validated", () => {
  // Each of these must FAIL well-formedness. If relaxing the absent case also
  // let a malformed date through, every row here goes green and the control is
  // worthless, so they are asserted one value at a time with the reason named.
  const badDates: readonly [unknown, string][] = [
    ["2023-02-30", "a day that does not exist"],
    ["2023-6-5", "not zero-padded"],
    ["not a date", "not a date at all"],
    ["2023-12-01T00:00:00Z", "a timestamp, not a day"],
    [20231201, "a number, not a string"],
    [{ when: "2023-12-01" }, "an object"],
  ];

  for (const [accessed, why] of badDates) {
    it(`CONTROL refuses ${JSON.stringify(accessed)} because it is ${why}`, () => {
      const ref = undated({ accessed } as Partial<WikiReference>);
      expect(referenceProblem(ref)).toContain("accessed");
      expect(isWellFormedReference(ref)).toBe(false);
      expect(sourceKey(ref)).toBeNull();
      expect(countDistinctSources([ref])).toEqual({ distinct: 0, duplicates: 0, malformed: 1 });
    });
  }

  it("CONTROL a missing title or bad url is still refused, dated or not", () => {
    expect(referenceProblem(undated({ title: "  " }))).toContain("title");
    expect(referenceProblem(undated({ url: "ftp://example.org/a" } as Partial<WikiReference>))).toContain("url");
    expect(referenceProblem(undated({ url: "javascript:alert(1)" } as Partial<WikiReference>))).toContain("url");
  });
});
