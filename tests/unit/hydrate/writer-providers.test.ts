// Mistral is not fit to write grounded prose and the measurement is not close.
// Over 51 bodies judged sentence-by-sentence against their own cited sources on
// 1 January 2027:
//
//   mistral      25 bodies, mean 57.1% of sentences refused, 24 over the guard
//   openrouter   13 bodies, mean  0.6% of sentences refused,  0 over the guard
//   groq          1 body,        7.1% refused,                0 over the guard
//
// The prompt was the same for all three, so the instruction is not the cause. A
// mistral body contained "his father sent him to Brussels in 1842" where the
// cited source says Manchester. The default rotation must therefore not include
// it; a run may still name it explicitly with --providers.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const src = readFileSync(path.join("scripts", "hydrate", "build-prose.mjs"), "utf8").replace(/\r/g, "");
const stripped = src.replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

describe("the writer's default provider rotation", () => {
  it("is read from one literal default in the source", () => {
    expect(stripped).toContain('flag("--providers") ?? "groq,openrouter"');
  });

  // Bound to its own line so a stray "mistral" in an unrelated string cannot
  // satisfy it, and so deleting the default does not leave this passing.
  it("does not name mistral in that default", () => {
    const line = stripped.split("\n").find((l) => l.includes('flag("--providers")'));
    expect(line).toBeDefined();
    expect(line).not.toMatch(/mistral/);
  });

  it("still lets a run choose its providers explicitly", () => {
    expect(stripped).toMatch(/flag\("--providers"\)\s*\?\?/);
  });
});
