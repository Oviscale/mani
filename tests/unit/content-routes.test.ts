import { describe, expect, it } from "vitest";
import { CATEGORIES } from "@/lib/http/validation";
import { categoryFromSlug, categorySlug, pageNumber, pageOffset, publicPath, slugifySegment } from "@/lib/content/routes";

describe("content route helpers", () => {
  it("creates reversible, accent-safe category slugs", () => {
    for (const category of CATEGORIES) expect(categoryFromSlug(categorySlug(category))).toBe(category);
    expect(slugifySegment("The Haçienda & Owt Else")).toBe("the-hacienda-owt-else");
  });

  it("normalizes invalid pagination to page one", () => {
    expect(pageNumber(undefined)).toBe(1);
    expect(pageNumber("0")).toBe(1);
    expect(pageNumber("abc")).toBe(1);
    expect(pageNumber("3")).toBe(3);
    expect(pageOffset(3, 24)).toBe(48);
  });

  it("builds stable public paths", () => {
    expect(publicPath("node", "alan turing")).toBe("/node/alan%20turing");
    expect(publicPath("category", "Words & Phrases")).toBe("/category/words-phrases");
  });
});

describe("a page number cannot be made large enough to break the query", () => {
  // /category/books?page=99999999999999999999 returned 500 on production at
  // 78151d7. Number.isInteger(1e20) is true, so the value was accepted, and the
  // offset it produced (2.4e21) is past what Postgres will take for a bigint.
  // The driver's error was rewrapped as DbUnavailableError and the page had no
  // catch, so a crawler following a bad link got a server error.
  it("refuses a page number beyond anything the archive could hold", () => {
    expect(pageNumber("99999999999999999999")).toBe(1);
    expect(pageNumber("1e20")).toBe(1);
    expect(pageNumber("9007199254740993")).toBe(1);
  });

  it("keeps the offset inside a range Postgres accepts", () => {
    expect(pageOffset(pageNumber("99999999999999999999"))).toBeLessThan(2 ** 31);
    expect(pageOffset(pageNumber("1000000000"))).toBeLessThan(2 ** 31);
  });

  it("CONTROL an ordinary page number still works", () => {
    expect(pageNumber("3")).toBe(3);
    expect(pageOffset(3)).toBe(48);
    // The cap is above anything the stated 2.3 million target would need.
    expect(pageNumber("95834")).toBe(95834);
  });
});
