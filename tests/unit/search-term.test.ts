import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { searchTerm } from "@/lib/content/routes";

// Measured on production at c0937ad, 29 Dec 2026:
//   GET /search?q=%00    -> 500  (Postgres refuses a NUL byte in a text parameter)
//   GET /search?q=a&q=b  -> 500  (Next hands a repeated parameter over as an
//                                 array, and the page called .trim() on it)
// Every expectation below is a literal. None is derived from the helper's own
// constants, so changing the helper cannot move the test with it.
describe("search term normalisation", () => {
  it("removes a NUL byte, which Postgres rejects outright", () => {
    expect(searchTerm("\u0000")).toBe("");
    expect(searchTerm("Man\u0000chester")).toBe("Manchester");
  });

  it("removes the other control characters, and turns tabs and newlines into a space", () => {
    expect(searchTerm("a\u0001b\u001fc\u007fd")).toBe("abcd");
    expect(searchTerm("Moss\tSide")).toBe("Moss Side");
    expect(searchTerm("Moss\r\nSide")).toBe("Moss Side");
  });

  it("takes the first value of a repeated parameter instead of throwing", () => {
    expect(searchTerm(["a", "b"])).toBe("a");
    expect(searchTerm([])).toBe("");
  });

  it("treats a missing parameter as an empty search", () => {
    expect(searchTerm(undefined)).toBe("");
  });

  it("trims, and caps the term at 100 characters", () => {
    expect(searchTerm("  Manchester  ")).toBe("Manchester");
    expect(searchTerm("a".repeat(101))).toBe("a".repeat(100));
    expect(searchTerm("a".repeat(100))).toBe("a".repeat(100));
  });

  it("CONTROL an ordinary term, including accents and punctuation, is left alone", () => {
    expect(searchTerm("The Haçienda & Owt Else")).toBe("The Haçienda & Owt Else");
  });

  it("is what the search page actually calls", () => {
    // The helper is worthless if the page keeps its own inline handling.
    const page = readFileSync("src/app/search/page.tsx", "utf8");
    expect(page).toMatch(/searchTerm\(\(await searchParams\)\.q\)/);
    expect(page).not.toMatch(/\.q \?\? ""/);
  });
});
