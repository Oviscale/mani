// prune-unsupported.mjs removes a sentence for three reasons — no citation, a
// name no cited page carries, a year no cited page carries — and for a fourth it
// did nothing: banned phrasing.
//
// Banned phrasing is a per-SENTENCE defect reported as a per-ENTRY refusal.
// validate-prose.mjs tests each BANNED pattern against the whole body, so one
// sentence saying "Wikipedia" or "its history reflects" fails the entry, and
// nothing in the chain removed that sentence. Measured on 1 January 2027 against
// the 24-body web batch after both prunes had run: 5 entries were held, each on
// exactly ONE banned phrase, in bodies of 500 to 1,100 words that were otherwise
// clean and publishable.
//
// The script is a CLI with no exports, so these tests run the real entry point
// on a real file, which is also the only way to see the share guard and the
// empty-section removal behave.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPT = path.join("scripts", "hydrate", "prune-unsupported.mjs");
const dir = mkdtempSync(path.join(tmpdir(), "mani-prune-banned-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

// Every sentence below appears verbatim in sourceText, so the grounding, year
// and citation checks all pass on all of them. The ONLY thing that can make the
// script cut a sentence here is the banned phrase, which is what these tests are
// for: a fixture that fails two checks at once cannot tell you which one fired.
const GROUNDED = [
  "Ardwick Baptist Hall opened in 1960.",
  "The congregation moved to Stockport Road in 1974.",
  "A community kitchen has run from the hall since 1988.",
  "The building was listed in 2004.",
] as const;

// Real bodies carry the marker INSIDE the sentence, before its full stop:
// "... in 2004 [1]." Written the other way round, "... in 2004. [1]", the
// marker starts the next sentence and sentencesOf reads two sentences as one, so
// cutting the banned one would take its neighbour with it.
const cite = (s: string) => s.replace(/\.$/, " [1].");

const run = (entries: unknown[], name: string) => {
  const input = path.join(dir, `${name}-in.json`);
  const output = path.join(dir, `${name}-out.json`);
  writeFileSync(input, JSON.stringify(entries));
  execFileSync("node", [SCRIPT, input, output], { encoding: "utf8" });
  return JSON.parse(readFileSync(output, "utf8"));
};

const entry = (body: string, extraSource = "") => [{
  slug: "ardwick-baptist-hall",
  references: [{ url: "https://example.org/a", publisher: "Example" }],
  sourceText: [`${GROUNDED.join(" ")} ${extraSource}`],
  body,
}];

describe("prune-unsupported and banned phrasing", () => {
  it("removes a sentence that names Wikipedia and keeps the rest", () => {
    const body = [
      "## History",
      `${cite(GROUNDED[0])} ${cite(GROUNDED[1])}`,
      "## Sources",
      `${cite("The hall is described on Wikipedia.")} ${cite(GROUNDED[2])}`,
      `${cite(GROUNDED[3])}`,
    ].join("\n");
    const [out] = run(entry(body, "The hall is described on Wikipedia."), "wikipedia");
    expect(out.body).not.toMatch(/Wikipedia/i);
    expect(out.body).toContain(cite(GROUNDED[0]));
    expect(out.body).toContain(cite(GROUNDED[2]));
    expect(out.body).toContain(cite(GROUNDED[3]));
  });

  it("removes an editorial-filler sentence bound to its construction", () => {
    const filler = "Its history reflects the area.";
    const body = [
      "## History",
      `${cite(GROUNDED[0])} ${cite(filler)}`,
      `${cite(GROUNDED[1])} ${cite(GROUNDED[2])}`,
      `${cite(GROUNDED[3])}`,
    ].join("\n");
    const [out] = run(entry(body, filler), "filler");
    expect(out.body).not.toContain("history reflects");
    expect(out.body).toContain(cite(GROUNDED[1]));
  });

  // The positive control. Without it a script that deleted every sentence, or
  // one whose pattern matched nothing at all, would pass the two tests above.
  it("leaves a body with no banned phrase exactly as it was", () => {
    const body = ["## History", ...GROUNDED.map((s) => cite(s))].join("\n");
    const [out] = run(entry(body), "clean");
    for (const s of GROUNDED) expect(out.body).toContain(cite(s));
    expect(out.body).toContain("## History");
  });

  // A body that is mostly banned phrasing needs rewriting, not trimming, and the
  // share guard must apply to this reason like any other.
  it("holds an entry whose banned phrasing is over the share guard", () => {
    const filler = "Its history reflects the area.";
    const body = [
      "## History",
      `${cite(GROUNDED[0])} ${cite(filler)}`,
      `${cite(filler)} ${cite(filler)}`,
    ].join("\n");
    const [out] = run(entry(body, filler), "overshare");
    expect(out.body).toBe(body);
  });

  // The whole point of the unit: a banned phrase must not cost the entry its
  // other sentences, which is what holding the entry did.
  it("keeps the entry publishable rather than failing it whole", () => {
    const body = [
      "## History",
      `${cite(GROUNDED[0])} ${cite("The hall is described on Wikipedia.")}`,
      `${cite(GROUNDED[1])} ${cite(GROUNDED[2])}`,
      `${cite(GROUNDED[3])}`,
    ].join("\n");
    const [out] = run(entry(body, "The hall is described on Wikipedia."), "publishable");
    // The one banned sentence goes; all four grounded ones stay. Asserting only
    // that the body is non-empty would pass on a body cut down to one word.
    expect(out.body).not.toMatch(/Wikipedia/i);
    for (const g of GROUNDED) expect(out.body).toContain(cite(g));
  });
});
