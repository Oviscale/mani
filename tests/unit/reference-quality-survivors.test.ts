// Rules that had no test and survived mutation, found by adversarial review.
//
// Each of these passed the whole suite when broken, which means the behaviour
// was accidental rather than specified. None of them is a new rule: this pins
// what the code already does so a later edit cannot quietly undo it.

import { describe, expect, it } from "vitest";
import {
  countDistinctSources,
  firstLinkableReference,
  firstWellFormedReference,
  referenceProblem,
  sourceKey,
} from "@/lib/content/reference-quality";
import type { WikiReference } from "@/lib/graph/shape";

describe("an offline source is identified by its AUTHOR before its publisher", () => {
  // L1: swapping the order silently merges two different books from the same
  // publisher, or splits one book catalogued under two imprints.
  it("uses the author when both are present", () => {
    const a = { kind: "book", title: "A History", author: "Alan Kidd", publisher: "Carnegie" } as WikiReference;
    const b = { kind: "book", title: "A History", author: "Alan Kidd", publisher: "Breedon" } as WikiReference;
    const c = { kind: "book", title: "A History", author: "Someone Else", publisher: "Carnegie" } as WikiReference;
    expect(sourceKey(a)).toBe(sourceKey(b));
    expect(sourceKey(a)).not.toBe(sourceKey(c));
    expect(countDistinctSources([a, b, c])).toEqual({ distinct: 2, duplicates: 1, malformed: 0 });
  });

  it("CONTROL falls back to the publisher when there is no author", () => {
    const pub = { kind: "book", title: "A History", publisher: "Carnegie" } as WikiReference;
    expect(referenceProblem(pub)).toBeNull();
    expect(sourceKey(pub)).not.toBe(sourceKey({ kind: "book", title: "A History", author: "Carnegie" } as WikiReference));
  });

  // The key must NAME the field it used. Asserting only that the two keys
  // differ is satisfied by tagging either one of them, so each tag is pinned.
  it("CONTROL the key records which field identified the source", () => {
    // Segments, not substrings. This asserted `toContain("author:")` until the
    // separator changed to U+001F on 14 December 2026; a substring check also
    // could not tell a field name from an author literally called "author".
    const byAuthor = sourceKey({ kind: "book", title: "A History", author: "Alan Kidd" } as WikiReference);
    const byPublisher = sourceKey({ kind: "book", title: "A History", publisher: "Carnegie" } as WikiReference);
    expect(byAuthor?.split("\u001F")).toEqual(["offline", "author", "alan kidd", "a history"]);
    expect(byPublisher?.split("\u001F")).toEqual(["offline", "publisher", "carnegie", "a history"]);
    expect(byAuthor).not.toBe(byPublisher);
  });
});

describe("an EMPTY url string counts as absent, not as a stated url", () => {
  // L2: dropping that branch makes `url: ""` a stated-and-unusable url, so every
  // offline book written with an empty string instead of a missing key vanishes.
  it.each([[""], ["   "]])("treats url %j as absent and falls through to the author", (url) => {
    const ref = { kind: "book", title: "A History", author: "Alan Kidd", url } as WikiReference;
    expect(referenceProblem(ref)).toBeNull();
    expect(countDistinctSources([ref]).distinct).toBe(1);
  });

  it("CONTROL an empty url with nothing naming the source is still malformed", () => {
    expect(referenceProblem({ kind: "book", title: "A History", url: "" } as WikiReference)).toContain("url");
  });
});

describe("the evidence link must be WELL-FORMED, not merely linkable", () => {
  // L4: dropping the well-formed test makes an untitled or future-dated entry
  // the page's Source link, which is exactly what the rail promises it is not.
  const good = { kind: "web", title: "Good", url: "https://example.org/good" } as WikiReference;

  it.each([
    ["an empty title", { kind: "web", title: "", url: "https://example.org/bad" }],
    ["a future accessed date", { kind: "web", title: "Bad", url: "https://example.org/bad", accessed: "2999-01-01" }],
    ["an impossible accessed date", { kind: "web", title: "Bad", url: "https://example.org/bad", accessed: "2023-02-30" }],
  ])("skips a reference with %s even though it has a url", (_n, bad) => {
    expect(firstLinkableReference([bad as WikiReference, good])).toBe(good);
  });

  it("CONTROL returns null rather than a malformed reference when there is no good one", () => {
    expect(firstLinkableReference([{ kind: "web", title: "", url: "https://example.org/bad" } as WikiReference])).toBeNull();
  });

  it("CONTROL firstWellFormedReference and firstLinkableReference differ only on the link", () => {
    const offline = { kind: "book", title: "A History", author: "Alan Kidd" } as WikiReference;
    expect(firstWellFormedReference([offline, good])).toBe(offline);
    expect(firstLinkableReference([offline, good])).toBe(good);
  });
});
