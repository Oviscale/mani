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

  it("declares no px font size below 12px", () => {
    // The rem and em scans both reported clean while nine declarations in px -
    // .oa-sub, .oa-nav, .oa-foot, .oa-contribute .oa-t, .gw-eyebrow, .gw-chip,
    // .gw-ask-note, .gw-cat-tag and .gw-btn small - shipped at 10px, 11px and
    // 11.5px. A live sweep of the deployed preview failed 27 of 28 cases on
    // them. The old CONTROL row was self-contained arithmetic, not a control on
    // this stylesheet, so it could not have caught any of it.
    const tooSmall = Array.from(css.matchAll(/font-size:\s*(\d*\.?\d+)px/g))
      .map((m) => Number(m[1]))
      .filter((size) => size < 12);
    expect(tooSmall.map((s) => `${s}px`)).toEqual([]);
  });

  it("declares no font SHORTHAND below 12px", () => {
    // Found by the sweep after the px scan was added: .oa-evidence-label and
    // .oa-related-kind set "font: 500 11px var(--mono)", and a scan for
    // "font-size:" does not see a shorthand. Same class of gap, one spelling
    // later - which is why this scan is written against the property, not a
    // list of selectors.
    const sizes = Array.from(css.matchAll(/(?:^|[;{])\s*font:\s*([^;}]+)/g))
      .map((m) => /(\d*\.?\d+)px/.exec(m[1] ?? ""))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => Number(m[1]));
    expect(sizes.length, "found no font shorthand, so this test read nothing").toBeGreaterThan(3);
    expect(sizes.filter((size) => size < 12).map((s) => `${s}px`)).toEqual([]);
  });

  it("CONTROL every scan above detects a size below the floor", () => {
    // Each control runs the SAME expression the check runs, against a corpus
    // that is known bad, so a change to the expression breaks the control too.
    // The previous version asserted arithmetic about a literal and could not.
    const bad = ".a { font-size: 0.74rem; } .b { font-size: 11px; } .c { font-size: 0.7em; } .d { font: 500 11px monospace; }";
    expect(Array.from(bad.matchAll(/font-size:\s*(\d*\.?\d+)rem/g)).map((m) => Number(m[1])).filter((s) => s < MIN_REM)).toEqual([0.74]);
    expect(Array.from(bad.matchAll(/font-size:\s*(\d*\.?\d+)px/g)).map((m) => Number(m[1])).filter((s) => s < 12)).toEqual([11]);
    expect(Array.from(bad.matchAll(/font-size:\s*(\d*\.?\d+)em/g)).map((m) => Number(m[1])).filter((s) => s < MIN_REM)).toEqual([0.7]);
    const shorthand = Array.from(bad.matchAll(/(?:^|[;{])\s*font:\s*([^;}]+)/g))
      .map((m) => /(\d*\.?\d+)px/.exec(m[1] ?? ""))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => Number(m[1]));
    expect(shorthand.filter((s) => s < 12)).toEqual([11]);
  });
});

describe("target size floor", () => {
  it("gives the brand mark a 24px minimum", () => {
    expect(css).toMatch(/\.oa-brandmark\s*\{[^}]*min-height:\s*24px/s);
  });
});
