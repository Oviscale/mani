// Three findings from the adversarial review of 1861da0, closed on 14 Dec 2026.
//
//   1. The invisible-character class was a hand-written list of 22 code points
//      and missed thirteen. A title of nothing but a soft hyphen, a Hangul
//      filler, a Braille blank or a tag character counted as a real title.
//   2. The source key joined its parts with a space, which a title and an
//      attribution can both contain, so author "John" + title "Smith History"
//      collided with author "John Smith" + title "History".
//   3. `author`, `year`, `note` and `publisher` were type-checked by neither
//      gate. An object passed both and rendered as "[object Object]".

import { describe, expect, it } from "vitest";
import { countDistinctSources, isWellFormedReference, referenceProblem, sourceKey } from "@/lib/content/reference-quality";
import type { WikiReference } from "@/lib/graph/shape";

const book = (over: Partial<WikiReference> = {}) => ({ kind: "book", title: "A History", author: "Alan Kidd", ...over }) as WikiReference;
const web = (over: Partial<WikiReference> = {}) => ({ kind: "web", title: "A Page", url: "https://example.org/a", ...over }) as WikiReference;

describe("a title of only invisible characters is empty", () => {
  // Every one of these passed as a real title before the class was derived from
  // Unicode properties instead of written out by hand.
  it.each([
    ["U+00AD soft hyphen", "­"],
    ["U+034F combining grapheme joiner", "͏"],
    ["U+061C Arabic letter mark", "؜"],
    ["U+180E Mongolian vowel separator", "᠎"],
    ["U+3164 Hangul filler", "ㅤ"],
    ["U+FFA0 halfwidth Hangul filler", "ﾠ"],
    ["U+2800 Braille blank", "⠀"],
    ["U+FE0F variation selector", "️"],
    ["U+E0020 tag space", "\u{E0020}"],
    ["U+E0041 tag letter A", "\u{E0041}"],
    ["U+FFF9 interlinear annotation anchor", "￹"],
    ["U+FFFA interlinear annotation separator", "￺"],
    ["U+FFFB interlinear annotation terminator", "￻"],
    ["U+FFFC object replacement", "￼"],
    ["C0 control", "\u0001"],
    ["U+200B zero width space", "​"],
    ["U+FEFF byte order mark", "﻿"],
    ["a lone combining acute", "́"],
    ["several mixed together", "­​ㅤ⠀"],
  ])("rejects a title of %s", (_name, title) => {
    expect(referenceProblem(web({ title }))).toBe("title is empty");
  });

  it.each([
    ["Arabic", "تاريخ مانشستر"],
    ["Persian with ZWNJ", "تاریخ‌نگاری"],
    ["Hebrew", "היסטוריה"],
    ["Hindi with ZWJ", "क‍ष"],
    ["Thai", "ประวัติศาสตร์"],
    ["Korean", "맨체스터 역사"],
    ["a ZWJ family emoji", "\u{1F468}‍\u{1F469}‍\u{1F467}"],
    ["an accented Latin title", "Café Royal"],
    ["a title with a trailing soft hyphen", "History­"],
  ])("still accepts a %s title", (_name, title) => {
    expect(referenceProblem(web({ title }))).toBeNull();
  });

  it("CONTROL a title that is only a space is still empty, and one real character is not", () => {
    expect(referenceProblem(web({ title: " " }))).toBe("title is empty");
    expect(referenceProblem(web({ title: "x" }))).toBeNull();
  });
});

describe("the source key cannot be made ambiguous by a space", () => {
  it("does not collide when the split between attribution and title moves", () => {
    const a = book({ author: "John", title: "Smith History" });
    const b = book({ author: "John Smith", title: "History" });
    expect(sourceKey(a)).not.toBe(sourceKey(b));
    // Two different books, so two distinct sources and no duplicate.
    const count = countDistinctSources([a, b]);
    expect(count.distinct).toBe(2);
    expect(count.duplicates).toBe(0);
  });

  it("does not collide when a host-shaped title meets a web page", () => {
    const a = web({ url: "https://example.org/a", title: "News Daily" });
    const b = web({ url: "https://news.example.org/x", title: "Daily" });
    expect(sourceKey(a)).not.toBe(sourceKey(b));
  });

  it("an author literally named like a field cannot impersonate one", () => {
    const a = book({ author: "publisher", title: "Carnegie History" });
    const b = book({ author: undefined, publisher: "Carnegie", title: "History" });
    expect(sourceKey(a)).not.toBe(sourceKey(b));
  });

  it("CONTROL the same source twice is still one source", () => {
    const count = countDistinctSources([book(), book()]);
    expect(count.distinct).toBe(1);
    expect(count.duplicates).toBe(1);
  });

  it("CONTROL a book and a web page sharing a title stay separate", () => {
    expect(sourceKey(book({ title: "Shared" }))).not.toBe(sourceKey(web({ title: "Shared" })));
  });
});

describe("optional fields must be renderable when present", () => {
  it.each([
    ["author", { name: "A" }],
    ["author", ["A", "B"]],
    ["author", 9],
    ["note", { x: 1 }],
    ["note", 5],
    ["publisher", 7],
    ["publisher", ["P"]],
  ])("rejects %s of a non-string type", (field, value) => {
    const ref = web({ [field]: value } as Partial<WikiReference>);
    expect(referenceProblem(ref)).toBe(`${field} is not a string`);
    expect(isWellFormedReference(ref)).toBe(false);
  });

  it.each([["author"], ["note"], ["publisher"]])("rejects an empty %s", (field) => {
    expect(referenceProblem(web({ [field]: "   " } as Partial<WikiReference>))).toBe(`${field} is empty`);
  });

  it.each([
    ["an object", { a: 1 }],
    ["a markup string", "<b>1990</b>"],
    ["a word", "nineteen ninety"],
    ["a five digit number string", "19900"],
  ])("rejects a year that is %s", (_name, year) => {
    // `as unknown` on purpose: the point of the check is values the TYPE forbids
    // but JSON from a manifest can still carry.
    expect(referenceProblem({ ...web(), year } as unknown as WikiReference)).toBe("year is not a year");
  });

  it.each([[1990], ["1990"], [812], ["812"]])("accepts the year %j", (year) => {
    expect(referenceProblem({ ...web(), year } as unknown as WikiReference)).toBeNull();
  });

  it.each([["author"], ["note"], ["publisher"]])("leaves %s absent and null alone, since all four are optional", (field) => {
    expect(referenceProblem(web({ [field]: null } as Partial<WikiReference>))).toBeNull();
    expect(referenceProblem(web())).toBeNull();
  });

  it("CONTROL a fully populated, well-formed reference still passes", () => {
    expect(
      referenceProblem(web({ author: "A Writer", publisher: "A Press", year: 1990, note: "p. 12", accessed: "2026-12-13" })),
    ).toBeNull();
  });
});
