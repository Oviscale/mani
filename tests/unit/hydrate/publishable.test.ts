// Publication used to require layerIgnoringImages === 1, which means TWELVE
// distinct cited sources. That conflates two different things: whether an entry
// is correct, and how much has ever been written about its subject.
//
// Measured on the 24 web-sourced bodies, 1 January 2027, after two prune rounds:
// 4 reached the layer 1 text floors and the manifest published 0 of 24. The
// median entry had 8 distinct sources against a floor of 12, and two rounds of
// source gathering across government, charity, archive, museum, university and
// news sites could not find more - these are small Manchester community
// subjects, and the pages do not exist.
//
// So the floor that moves is the SOURCE COUNT, and nothing else. A body must
// still be lexically clean, still pass the judge, still be bound to its own hash,
// and still clear the word, section and lead-paragraph floors. It may now fall
// short only on cited references and on the image, which is the one thing the
// site already reports on the page itself.
import { describe, expect, it } from "vitest";
import { publishable } from "../../../scripts/hydrate/publishable.mjs";

const hash = (t: string) => `h:${t.length}`;
const BODY = "x".repeat(40);
const entry = { slug: "keith-stephens", body: BODY };

const report = (over: Record<string, unknown> = {}) => ({
  slug: "keith-stephens", bodyHash: hash(BODY), words: 540, sections: 6,
  distinctSources: 6, layerIgnoringImages: 0, missing: ["citedReferences", "image"],
  ungrounded: 0, inventedYears: 0, uncitedSentences: 0, bannedPhrases: [], markersOutOfRange: 0,
  ...over,
});
const verdict = (over: Record<string, unknown> = {}) => ({ slug: "keith-stephens", verdict: "pass", bodyHash: hash(BODY), ...over });

describe("what may go into a text manifest", () => {
  it("publishes a clean, judged body that is short only on cited sources", () => {
    expect(publishable(entry, report(), verdict(), hash)).toBe(true);
  });

  it("still publishes a full layer 1 body", () => {
    expect(publishable(entry, report({ layerIgnoringImages: 1, distinctSources: 14, missing: ["image"] }), verdict(), hash)).toBe(true);
  });

  it("holds a body with too few sources even to be worth an entry", () => {
    expect(publishable(entry, report({ distinctSources: 4 }), verdict(), hash)).toBe(false);
  });

  it("holds a body that is short on WORDS, not just on sources", () => {
    expect(publishable(entry, report({ missing: ["citedReferences", "image", "words"] }), verdict(), hash)).toBe(false);
  });

  it("holds a body that is short on sections", () => {
    expect(publishable(entry, report({ missing: ["citedReferences", "image", "sections"] }), verdict(), hash)).toBe(false);
  });

  it("holds a body with no lead paragraph", () => {
    expect(publishable(entry, report({ missing: ["citedReferences", "image", "lead"] }), verdict(), hash)).toBe(false);
  });

  it.each([
    ["an ungrounded sentence", { ungrounded: 1 }],
    ["an invented year", { inventedYears: 1 }],
    ["an uncited sentence", { uncitedSentences: 1 }],
    ["a banned phrase", { bannedPhrases: ["remarkable"] }],
    ["a marker past the list", { markersOutOfRange: 1 }],
  ])("holds a body with %s", (_label, over) => {
    expect(publishable(entry, report(over), verdict(), hash)).toBe(false);
  });

  it("holds a body the judge failed", () => {
    expect(publishable(entry, report(), verdict({ verdict: "fail" }), hash)).toBe(false);
  });

  it("holds a body whose report was written for different text", () => {
    expect(publishable(entry, report({ bodyHash: "h:999" }), verdict(), hash)).toBe(false);
  });

  it("holds a body whose VERDICT was written for different text", () => {
    expect(publishable(entry, report(), verdict({ bodyHash: "h:999" }), hash)).toBe(false);
  });

  it("holds an entry with no body, no report or no verdict", () => {
    expect(publishable({ slug: "x" }, report(), verdict(), hash)).toBe(false);
    expect(publishable(entry, undefined, verdict(), hash)).toBe(false);
    expect(publishable(entry, report(), undefined, hash)).toBe(false);
  });
});
