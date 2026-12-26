import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATEGORY_SLOTS, categorySlot } from "@/lib/graph/palette";
import { CATEGORIES } from "@/lib/http/validation";

const css = readFileSync("src/app/globals.css", "utf8");

/** The three surfaces a category dot or node is drawn on. */
const BACKGROUNDS = ["#0b0f17", "#141b27", "#141e2c"] as const;

function channels(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

function relativeLuminance(hex: string): number {
  const linear = (v: number): number => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const [r, g, b] = channels(hex);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrast(a: string, b: string): number {
  const [x, y] = [relativeLuminance(a), relativeLuminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function tokenFor(slot: number): string | null {
  return css.match(new RegExp(`--cat-${slot}:\\s*(#[0-9a-fA-F]{6})`))?.[1] ?? null;
}

describe("category palette", () => {
  it("has one slot per category", () => {
    expect(CATEGORY_SLOTS).toBe(CATEGORIES.length);
  });

  it("gives every category its own slot, so none inherits another's colour", () => {
    const slots = CATEGORIES.map((c) => categorySlot(c));
    expect(new Set(slots).size).toBe(CATEGORIES.length);
  });

  it("maps each category to its own index while Owt Else stays last", () => {
    CATEGORIES.forEach((category, index) => expect(categorySlot(category)).toBe(index));
    expect(CATEGORIES[CATEGORIES.length - 1]).toBe("Owt Else");
  });

  it("defines a --cat-N colour token for every slot", () => {
    const missing = Array.from({ length: CATEGORY_SLOTS }, (_, s) => s).filter((s) => tokenFor(s) === null);
    expect(missing).toEqual([]);
  });

  it("defines a .gw-cat-N class for every slot", () => {
    const missing = Array.from({ length: CATEGORY_SLOTS }, (_, s) => s).filter(
      (s) => !css.includes(`.gw-cat-${s} { --c: var(--cat-${s}); }`),
    );
    expect(missing).toEqual([]);
  });

  it("gives every category colour at least 3:1 on every background (WCAG 1.4.11)", () => {
    const failures: string[] = [];
    for (let slot = 0; slot < CATEGORY_SLOTS; slot += 1) {
      const hex = tokenFor(slot);
      if (hex === null) continue;
      for (const bg of BACKGROUNDS) {
        const ratio = contrast(hex, bg);
        if (ratio < 3) failures.push(`--cat-${slot} ${hex} on ${bg} = ${ratio.toFixed(2)}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("CONTROL a colour that breaches the 3:1 bar is detected", () => {
    // Without this row the contrast test above could pass by reading nothing.
    expect(contrast("#17603a", "#141e2c")).toBeLessThan(3); // measured 2.21
    expect(contrast("#64d89a", "#141e2c")).toBeGreaterThanOrEqual(3);
  });

  it("CONTROL an unknown category still lands inside the palette range", () => {
    const slot = categorySlot("Not A Real Category");
    expect(slot).toBeGreaterThanOrEqual(0);
    expect(slot).toBeLessThan(CATEGORY_SLOTS);
  });
});
