import { readFileSync } from "node:fs";
import path from "node:path";
// The writer was told "At least 1000 words in total" whatever it had to write
// from. With the minimum of six sources that is about 170 words per source, far
// more than a council page or a charity register entry can support, so the model
// padded - and the judge caught the padding as ungrounded sentences.
//
// Measured on the 24 web-sourced bodies, 1 January 2027. Six blew the one-third
// guard outright and had to be held whole rather than pruned: Sikh Temple Monton
// Street 28 of 38 sentences refused, Moss Side Millennium Powerhouse 37 of 61,
// photojournalism and the Moss Side riots 32 of 54, mither 39 of 73, Moss Side
// Baptist Church 16 of 38, Windrush Generations 21 of 62. These are exactly the
// thin-source subjects.
//
// So the target scales with the evidence. The cap stays 1000 because that is
// what the layer 2 floor of 900 words needs, and the floor stays 350 because
// layer 1 needs 250 and a body has to clear it with room for a prune.
import { describe, expect, it } from "vitest";
import { wordTarget } from "../../../scripts/hydrate/word-target.mjs";

describe("the writer's word target", () => {
  it("asks a six-source entry for far less than a thousand words", () => {
    expect(wordTarget(6)).toBeLessThan(500);
    expect(wordTarget(6)).toBeGreaterThanOrEqual(350);
  });

  it("still asks a well-sourced entry for a thousand", () => {
    expect(wordTarget(20)).toBe(1000);
    expect(wordTarget(40)).toBe(1000);
  });

  it("never asks for less than 350 words, which layer 1 needs with room to prune", () => {
    for (const n of [0, 1, 2, 6]) expect(wordTarget(n)).toBeGreaterThanOrEqual(350);
  });

  it("never asks for more than 1000, the layer 2 floor plus headroom", () => {
    for (const n of [15, 30, 100, 1000]) expect(wordTarget(n)).toBeLessThanOrEqual(1000);
  });

  it("never asks for less as the sources grow", () => {
    let last = 0;
    for (let n = 0; n <= 60; n++) {
      const got = wordTarget(n);
      expect(got).toBeGreaterThanOrEqual(last);
      last = got;
    }
  });

  // The control that matters: the prompt must carry the COMPUTED figure. A
  // literal 1000 left in the template would make every test above decorative.
  it("is what the writer's prompt actually asks for, with no literal 1000 left", () => {
    const src = readFileSync(path.join("scripts", "hydrate", "build-prose.mjs"), "utf8");
    const stripped = src.split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
    expect(stripped).toMatch(/At least \$\{wordTarget\(refs\.length\)\} words/);
    expect(stripped).not.toMatch(/At least 1000 words/);
  });
});
