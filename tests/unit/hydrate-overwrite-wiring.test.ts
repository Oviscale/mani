// That neither script can write to entities except through the guarded path.
//
// The previous version of this file pinned the read, the verdict and the `continue`
// of each apply loop as strings in order. Seventeen mutations removed or loosened
// the guard with the whole suite green, because a string pin cannot see whether a
// block is reachable or what is passed into it. The behaviour is now pinned by a
// fake client in hydrate-write.test.ts; what remains here is the one thing a
// behaviour test cannot check - that no OTHER route to the table was left behind.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(path.resolve(process.cwd(), p), "utf8").replace(/\r\n/g, "\n");
// Comments are stripped before matching, so an explanation of a guard can never be
// what satisfies an assertion that the guard exists.
const stripComments = (src: string) => src.replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

const SCRIPTS = [
  { file: "scripts/hydrate-text.mjs", fn: "writeTextRow" },
  { file: "scripts/hydrate-image.ts", fn: "writeImageRow" },
];

describe.each(SCRIPTS)("$file", ({ file, fn }) => {
  const src = stripComments(read(file));

  it("contains no update statement against entities of its own", () => {
    // This is the assertion that matters. Every mutation that re-enabled an
    // unguarded write had to put one of these back, and this sees all of them.
    expect(src).not.toMatch(/update\s+entities\s+set/i);
  });

  it("contains no insert into the decision ledger of its own", () => {
    expect(src).not.toMatch(/insert\s+into\s+decision_ledger/i);
  });

  it(`routes every write through ${fn}`, () => {
    expect(src).toContain(`await ${fn}(client, {`);
    expect(src).toContain(`import { ${fn} } from "../src/lib/content/hydrate-write.ts";`);
  });

  it("passes the --replace flag through rather than hard-coding it", () => {
    expect(src).toContain('const replace = process.argv.includes("--replace");');
    expect(src).toMatch(/\{ replace \}\)/);
  });

  it("counts a left-alone row separately from an updated one", () => {
    expect(src).toContain('outcome === "updated"');
    expect(src).toContain("leftAlone.push");
  });
});

describe("control: these pins fail on the edits they exist to catch", () => {
  const text = stripComments(read("scripts/hydrate-text.mjs"));
  const image = stripComments(read("scripts/hydrate-image.ts"));

  it("a script that writes its own update is caught", () => {
    const mutated = `${text}\nawait client.query("update entities set summary = $2 where slug = $1", [s, b]);`;
    expect(/update\s+entities\s+set/i.test(mutated)).toBe(true);
    expect(/update\s+entities\s+set/i.test(text)).toBe(false);
  });

  it("a script that stops calling the guarded write is caught", () => {
    expect(image.replace("await writeImageRow(client, {", "await rawWrite(client, {")).not.toContain("await writeImageRow(client, {");
  });

  it("a script that hard-codes replace is caught", () => {
    const mutated = text.replace('const replace = process.argv.includes("--replace");', "const replace = true;");
    expect(mutated).not.toContain('const replace = process.argv.includes("--replace");');
  });
});
