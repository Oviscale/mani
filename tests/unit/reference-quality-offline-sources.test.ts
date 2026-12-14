// A reference with no URL can still be a source.
//
// 14 December 2026, owner's decision (option a). All 26 URL-less references in
// data/manifests are `kind: "book"`; every one carries an `author` and NOT ONE
// carries a `publisher`, so the rule is written on author-or-publisher. The
// argument is the one that made `accessed` optional: a reader can check
// "Alan Kidd, Manchester: A History (2006)" in a library, so calling it
// malformed understated /node/manchester's sourcing.
//
// A title alone is still not a source, and a STATED url that is not http(s) is
// still fatal — it must not fall through to the author and be counted anyway.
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

/** The real Alan Kidd row from data/manifests, verbatim. */
const kidd = { kind: "book", author: "Alan Kidd", title: "Manchester: A History", year: 2006, note: "Carnegie Publishing" } as WikiReference;
/** The Wikipedia row that sits beside it on /node/manchester. */
const wiki = { kind: "web", title: "Wikipedia: Manchester", url: "https://en.wikipedia.org/wiki/Manchester" } as WikiReference;

describe("a reference with no URL", () => {
  it("counts when it names an author", () => {
    expect(referenceProblem(kidd)).toBeNull();
    expect(isWellFormedReference(kidd)).toBe(true);
    expect(sourceKey(kidd)).not.toBeNull();
  });

  it("counts when it names a publisher instead of an author", () => {
    const pub = { kind: "book", title: "A History", publisher: "Carnegie Publishing" } as WikiReference;
    expect(referenceProblem(pub)).toBeNull();
  });

  // The live regression this decision fixes.
  it("CONTROL /node/manchester's two references are two distinct sources", () => {
    expect(countDistinctSources([wiki, kidd])).toEqual({ distinct: 2, duplicates: 0, malformed: 0 });
  });

  it("CONTROL a bare title with no url, author or publisher is NOT a source", () => {
    const bare = { kind: "book", title: "Some Book" } as WikiReference;
    expect(referenceProblem(bare)).toContain("url");
    expect(countDistinctSources([bare])).toEqual({ distinct: 0, duplicates: 0, malformed: 1 });
  });

  it("CONTROL a note alone does not stand in for an author or publisher", () => {
    const noteOnly = { kind: "book", title: "Some Book", note: "Carnegie Publishing" } as WikiReference;
    expect(isWellFormedReference(noteOnly)).toBe(false);
  });

  // The security trap: the author must not rescue a url that was stated and is bad.
  it.each([["javascript:alert(1)"], ["ftp://example.org/a"], ["not a url"], ["https://user:pw@example.org/a"]])(
    "CONTROL a stated but unusable url (%s) is fatal even with an author",
    (url) => {
      const ref = { ...kidd, url } as WikiReference;
      expect(referenceProblem(ref)).toContain("url");
      expect(isWellFormedReference(ref)).toBe(false);
      expect(countDistinctSources([ref])).toEqual({ distinct: 0, duplicates: 0, malformed: 1 });
    },
  );

  it("still validates a stated accessed date on an offline source", () => {
    expect(referenceProblem({ ...kidd, accessed: "2023-02-30" } as WikiReference)).toContain("accessed");
    expect(referenceProblem({ ...kidd, accessed: "2026-12-01" } as WikiReference)).toBeNull();
  });
});

describe("the identity of an offline source", () => {
  it("is the author plus the title, so the same book twice is one source", () => {
    expect(countDistinctSources([kidd, { ...kidd, year: 1999 }]).distinct).toBe(1);
  });

  it("separates two books by the same author", () => {
    const other = { ...kidd, title: "The Manchester Bourgeoisie" } as WikiReference;
    expect(sourceKey(other)).not.toBe(sourceKey(kidd));
  });

  it("separates the same title by different authors", () => {
    const other = { ...kidd, author: "Someone Else" } as WikiReference;
    expect(sourceKey(other)).not.toBe(sourceKey(kidd));
  });

  // A host key and an offline key must never collide, or a book could silently
  // cancel out a web page.
  it("CONTROL an offline key never equals a host key", () => {
    const web = { kind: "web", title: "Manchester: A History", url: "https://alan-kidd.example/x" } as WikiReference;
    expect(sourceKey(web)).not.toBe(sourceKey(kidd));
  });
});

describe("the page's evidence link", () => {
  // page.tsx reads `firstLinkableReference(refs)?.url`. If it used
  // firstWellFormedReference, the Kidd book would be returned first and the
  // evidence link would vanish from /node/manchester even though the Wikipedia
  // reference sits right beside it.
  it("skips an offline source and returns one that actually has a URL", () => {
    expect(firstLinkableReference([kidd, wiki])).toBe(wiki);
    expect(firstLinkableReference([kidd])).toBeNull();
  });

  it("CONTROL firstWellFormedReference still returns the offline source first", () => {
    expect(firstWellFormedReference([kidd, wiki])).toBe(kidd);
  });
});
