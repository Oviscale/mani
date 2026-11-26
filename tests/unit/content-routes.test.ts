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
