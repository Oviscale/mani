// Round two of the adversarial review, 14 Dec 2026. Everything here is either a
// hole the first fix left, or a regression the first fix introduced.
//
//   - Private use, unassigned, noncharacters, lone surrogates and the musical
//     null notehead still passed as titles.
//   - Stripping every invisible character to build the KEY folded the England
//     and Scotland flags onto each other, because tag characters are exactly
//     what tells them apart. Emptiness and identity are now separate rules.
//   - "Marks are only stripped when they are all that is left" was true but
//     unguarded: stripping every mark always left the suite green, because NFKC
//     composes "café" to one character so that case cannot detect it. A Thai and
//     a Hebrew title, which have no precomposed form, can.
//   - NFKC itself was unpinned; swapping it for NFC changed nothing visible.
//   - The optional-field emptiness test was `trim()`, so a zero-width-space
//     author passed.
//   - The year rule accepted -5, 0, 1.5, 1e21, "0012" and " 12 ".

import { describe, expect, it } from "vitest";
import { countDistinctSources, referenceProblem, sourceKey } from "@/lib/content/reference-quality";
import type { WikiReference } from "@/lib/graph/shape";

const web = (over: Partial<WikiReference> = {}) => ({ kind: "web", title: "A Page", url: "https://example.org/a", ...over }) as WikiReference;
const at = (url: string, title: string) => web({ url, title });

describe("characters that render as nothing or as a box are not a title", () => {
  it.each([
    ["U+E000 private use", ""],
    ["U+F8FF private use", ""],
    ["U+0378 unassigned", "͸"],
    ["U+FFFF noncharacter", "￿"],
    ["U+FDD0 noncharacter", "﷐"],
    ["a lone high surrogate", "\uD800"],
    ["a lone low surrogate", "\uDC00"],
    ["U+1D159 musical null notehead", "\u{1D159}"],
  ])("rejects a title of %s", (_n, title) => {
    expect(referenceProblem(web({ title }))).toBe("title is empty");
  });

  it("CONTROL a real title containing one private use character is still a title", () => {
    expect(referenceProblem(web({ title: "History of Manchester" }))).toBeNull();
  });
});

describe("emptiness and identity are different questions", () => {
  it("does NOT fold the England and Scotland flags onto each other", () => {
    // Both are U+1F3F4 plus tag characters; the tags are the whole difference.
    // Stripping invisibles for the key made them one source.
    const eng = "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}";
    const sco = "\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}";
    expect(sourceKey(at("https://example.org/1", eng))).not.toBe(sourceKey(at("https://example.org/1", sco)));
    expect(countDistinctSources([at("https://e.org/1", eng), at("https://e.org/1", sco)]).distinct).toBe(2);
  });

  it("keeps two Persian titles that differ only by a zero-width non-joiner apart", () => {
    const a = at("https://example.org/1", "تاریخ‌نگاری");
    const b = at("https://example.org/1", "تاریخنگاری");
    expect(sourceKey(a)).not.toBe(sourceKey(b));
  });

  it("does not strip combining marks from a script with no precomposed form", () => {
    // Thai and Hebrew: if marks were stripped from the key, these would collide.
    const thai = [at("https://example.org/1", "กำ"), at("https://example.org/1", "กา")];
    expect(sourceKey(thai[0])).not.toBe(sourceKey(thai[1]));
    const heb = [at("https://example.org/1", "שָׁלוֹם"), at("https://example.org/1", "שלום")];
    expect(sourceKey(heb[0])).not.toBe(sourceKey(heb[1]));
    const arabic = [at("https://example.org/1", "كِتَاب"), at("https://example.org/1", "كتاب")];
    expect(sourceKey(arabic[0])).not.toBe(sourceKey(arabic[1]));
  });

  it("CONTROL a title of only combining marks is still empty", () => {
    expect(referenceProblem(web({ title: "́" }))).toBe("title is empty");
    expect(referenceProblem(web({ title: "ำ" }))).toBeNull();
  });
});

describe("NFKC is the identity rule, and it is deliberate", () => {
  it.each([
    ["superscript", "x²", "x2"],
    ["subscript", "H₂O", "H2O"],
    ["a ligature", "ﬁsh", "fish"],
    ["fullwidth", "Ｍａｎchester", "Manchester"],
  ])("treats %s as the same source typed differently", (_n, a, b) => {
    expect(sourceKey(at("https://example.org/1", a))).toBe(sourceKey(at("https://example.org/1", b)));
    expect(countDistinctSources([at("https://e.org/1", a), at("https://e.org/1", b)]).distinct).toBe(1);
  });

  it("CONTROL two genuinely different titles on one host are still two sources", () => {
    expect(countDistinctSources([at("https://e.org/1", "Alpha"), at("https://e.org/1", "Beta")]).distinct).toBe(2);
  });

  it("CONTROL case and surrounding space do not make a new source", () => {
    expect(sourceKey(at("https://e.org/1", "  A Page  "))).toBe(sourceKey(at("https://e.org/1", "a page")));
  });
});

describe("an optional field that shows nothing is empty, not merely untrimmed", () => {
  it.each([
    ["author", "​"],
    ["author", "­"],
    ["note", "⠀"],
    ["publisher", "­"],
    ["publisher", "﻿"],
    ["note", "́"],
  ])("rejects %s of an invisible-only string", (field, value) => {
    expect(referenceProblem(web({ [field]: value } as Partial<WikiReference>))).toBe(`${field} is empty`);
  });

  it("CONTROL a real author with an embedded soft hyphen is still fine", () => {
    expect(referenceProblem(web({ author: "Al­an Kidd" }))).toBeNull();
  });
});

describe("a year must be one whole year, in one form", () => {
  it.each([[-5], [0], [1.5], [99999], [1e21], [-1]])("rejects the number %j", (year) => {
    expect(referenceProblem({ ...web(), year } as unknown as WikiReference)).toBe("year is not a year");
  });

  it.each([["0012"], [" 12 "], ["0"], ["12.0"], ["MCMXC"], [""], ["19900"]])("rejects the string %j", (year) => {
    expect(referenceProblem({ ...web(), year } as unknown as WikiReference)).toBe("year is not a year");
  });

  it.each([[1990], [1], [9999], ["1990"], ["1"], ["812"]])("accepts %j", (year) => {
    expect(referenceProblem({ ...web(), year } as unknown as WikiReference)).toBeNull();
  });

  it("CONTROL an absent year is fine, because the field is optional", () => {
    expect(referenceProblem(web())).toBeNull();
    expect(referenceProblem(web({ year: null }))).toBeNull();
  });
});
