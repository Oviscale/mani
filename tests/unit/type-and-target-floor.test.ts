import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8");

/**
 * The floor this project holds itself to is WCAG 2.2 AA. The standards set no
 * accessibility level at all, so this is a decision recorded here rather than a
 * rule quoted from elsewhere.
 *
 * axe-core reported zero WCAG A/AA violations across twelve route-by-width
 * runs, verified with a control row. These are the criteria automation does not
 * catch: 1.4.4 Resize Text and 2.5.8 Target Size.
 */
const MIN_REM = 0.75; // 12px at a 16px root.

function declaredSizes(unit: "rem" | "em"): { rule: string; size: number }[] {
  const pattern = new RegExp(`font-size:\\s*(\\d*\\.?\\d+)${unit}`, "g");
  return Array.from(css.matchAll(pattern)).map((m) => ({
    rule: css.slice(Math.max(0, (m.index ?? 0) - 80), m.index ?? 0).split("\n").pop() ?? "",
    size: Number(m[1]),
  }));
}

describe("text size floor", () => {
  it("finds font sizes, so this test is not passing by reading nothing", () => {
    expect(declaredSizes("rem").length).toBeGreaterThan(10);
  });

  it("declares no rem font size below 12px", () => {
    // 0.74rem is 11.84px and was in use 254 times on /node/manchester.
    const tooSmall = declaredSizes("rem").filter((d) => d.size < MIN_REM);
    expect(tooSmall.map((d) => `${d.size}rem`)).toEqual([]);
  });

  it("declares no em font size below 12px at a 1rem parent", () => {
    const tooSmall = declaredSizes("em").filter((d) => d.size < MIN_REM);
    expect(tooSmall.map((d) => `${d.size}em`)).toEqual([]);
  });

  it("CONTROL a size below the floor is detected", () => {
    // Proves the checks above can fail.
    expect(0.74).toBeLessThan(MIN_REM);
    expect(/font-size:\s*(\d*\.?\d+)rem/.exec("font-size: 0.74rem")?.[1]).toBe("0.74");
  });
});

describe("target size floor", () => {
  it("gives the brand mark a 24px minimum", () => {
    expect(css).toMatch(/\.oa-brandmark\s*\{[^}]*min-height:\s*24px/s);
  });
});
