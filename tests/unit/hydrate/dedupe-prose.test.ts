// 23 of 145 written bodies repeat whole sentences verbatim - 211 duplicate
// occurrences in all, up to 28% of one body (bobby-charlton, 43 of 151; and
// hetain-patel, 32 of 115). Both writers do it, openrouter and mistral alike.
// Nothing in the pipeline noticed: the text is true, cited and passes every
// lexical check, so a page would have published the same paragraph three times.
//
// Offline: this drives the real script over fixtures in a temp directory.
import { describe, expect, it, beforeAll } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const SCRIPT = path.join(process.cwd(), "scripts", "hydrate", "dedupe-prose.mjs");

// The marker sits BEFORE the full stop, as every written body in this pipeline
// writes it: "... on Albert Square [1]." The first version of these fixtures put
// it after - "Albert Square.[1]" - and sentencesOf, which splits on a terminator
// followed by whitespace, returned each paragraph as a single sentence. Nothing
// was a duplicate of anything and five pins failed for the wrong reason.
const S = {
  a: "Manchester Town Hall is a Victorian building on Albert Square [1].",
  b: "It was designed by Alfred Waterhouse and opened in 1877 [1].",
  c: "The building is Grade I listed [2].",
  d: "The clock tower carries a peal of bells [2].",
};

const entry = (slug: string, body: string) => ({
  slug, label: slug, body, provider: "openrouter",
  references: Array.from({ length: 14 }, (_, i) => ({
    kind: "wikipedia", title: `T${i + 1}`, url: `https://example.org/${i + 1}`,
    publisher: "P", accessed: "2027-01-01",
  })),
});

// A body that meets the layer 1 word floor of 250 ONLY because of its repeats.
// The first version of this fixture turned on the cited-references floor and
// could not fail: deduplication keeps the FIRST occurrence, so the citation a
// repeated sentence carries is never the one removed. The word count is the
// floor deduplication can actually take away.
const PAD = (n: number) =>
  `Sentence number ${n} of the fixture carries ordinary words toward the word floor [2].`;
// 17 is the boundary, read off gradeHydration itself: at 17 distinct pads the
// body meets the word floor with its two repeats and misses it without them.
const PADS = Array.from({ length: 17 }, (_, i) => PAD(i + 1));
const FLOOR_BODY = [
  "The subject is a fixture used only to measure the floors [1].", "",
  "## One", "", PADS.join(" "), "",
  "## Two", "",
  // Two sentences said a second time, which is what lifts the body over 250
  // words. Two repeats in twenty-one sentences is well under the one-third
  // guard, so the guard under test here is the floor, not the share. The first
  // version repeated ONE sentence fourteen times, which tripped the share guard
  // instead and proved nothing about the floor.
  `${PAD(1)} ${PAD(2)}`, "",
].join("\n");
const FLOOR_REFS = Array.from({ length: 14 }, (_, i) => ({
  kind: "wikipedia", title: `T${i + 1}`, url: `https://example.org/${i + 1}`,
  publisher: "P", accessed: "2027-01-01",
}));

const bodies: Record<string, string> = {};
let out: Record<string, { body: string }>;
let report: Array<Record<string, unknown>>;

beforeAll(() => {
  const dir = mkdtempSync(path.join(tmpdir(), "mani-dedupe-"));

  // The shape of the real defect: a sentence repeated in a later paragraph.
  bodies.repeated = `${S.a} ${S.b}\n\n## Later\n\n${S.c} ${S.a}`;
  // Three occurrences, as in hetain-patel.
  bodies.thrice = `${S.a} ${S.b}\n\n## Two\n\n${S.a} ${S.c}\n\n## Three\n\n${S.a} ${S.d}`;
  // No repetition at all: must pass through byte for byte.
  bodies.clean = `${S.a} ${S.b}\n\n## Later\n\n${S.c} ${S.d}`;
  // A section that exists only to repeat an earlier sentence: the heading goes
  // with it.
  bodies.emptied = `${S.a} ${S.b}\n\n## Repeats\n\n${S.a}`;
  // Whitespace differs, the sentence does not. Still a duplicate.
  bodies.spacing = `${S.a} ${S.b}\n\n## Later\n\n${S.a.replace(" is ", "  is  ")} ${S.c}`;

  // Differs from its first occurrence only in case.
  bodies.casing = `${S.a} ${S.b}\n\n## Later\n\n${S.a.toUpperCase()} ${S.c}`;
  // Meets the cited-references floor only because of a repeated sentence that
  // carries the twelfth distinct source. Read off the repository's own grader.
  bodies.floor = FLOOR_BODY;

  const prose = Object.entries(bodies).map(([slug, body]) => (slug === "floor"
    ? { ...entry(slug, body), references: FLOOR_REFS }
    : entry(slug, body)));
  const p = (n: string) => path.join(dir, n);
  writeFileSync(p("prose.json"), JSON.stringify(prose));
  execFileSync(process.execPath, [SCRIPT, p("prose.json"), p("out.json"), "--report", p("report.json")],
    { cwd: dir, encoding: "utf8" });

  const rows = JSON.parse(readFileSync(p("out.json"), "utf8")) as Array<{ slug: string; body: string }>;
  out = Object.fromEntries(rows.map((r) => [r.slug, r]));
  report = JSON.parse(readFileSync(p("report.json"), "utf8"));
});

describe("a sentence repeated verbatim is removed after its first use", () => {
  it("the script is on disk", () => {
    expect(existsSync(SCRIPT)).toBe(true);
  });

  it("keeps the first occurrence and drops the second", () => {
    const body = out.repeated!.body;
    expect(body.split(S.a)).toHaveLength(2);
    expect(body).toContain(S.b);
    expect(body).toContain(S.c);
  });

  it("drops both later occurrences when a sentence appears three times", () => {
    expect(out.thrice!.body.split(S.a)).toHaveLength(2);
    for (const s of [S.b, S.c, S.d]) expect(out.thrice!.body).toContain(s);
  });

  it("treats a sentence whose only difference is spacing as the same sentence", () => {
    const body = out.spacing!.body;
    expect(body).not.toMatch(/Town {2}Hall|Hall {2}is|is {2}a/);
    expect(body.split("Victorian building")).toHaveLength(2);
    expect(body).toContain(S.c);
  });

  it("removes a heading left with nothing under it", () => {
    expect(out.emptied!.body).not.toContain("## Repeats");
    expect(out.emptied!.body).toContain(S.a);
  });

  it("CONTROL: a body with no repetition is returned unchanged", () => {
    expect(out.clean!.body).toBe(bodies.clean);
  });

  it("reports what it removed, per entry", () => {
    const rows = report.filter((r) => r.slug === "thrice");
    expect(rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(rows)).toContain("Victorian building");
  });

  it("CONTROL: the fixtures really do repeat, or this proves nothing", () => {
    expect(bodies.repeated!.split(S.a)).toHaveLength(3);
    expect(bodies.thrice!.split(S.a)).toHaveLength(4);
    expect(bodies.clean!.split(S.a)).toHaveLength(2);
  });
});

// Each of the three rows below was written because a mutant survived without it:
// dropping the lower-casing, testing /^#{1,6}/ instead of /^#{1,6}\s/, and
// removing the floor guard all left the pins green.
describe("the boundaries of the key and the floor guard", () => {
  it("treats a repeat in different case as the same sentence", () => {
    expect(out.casing!.body.toLowerCase().split("victorian building")).toHaveLength(2);
    expect(out.casing!.body).toContain(S.c);
  });

  it("holds an entry that meets the word floor only because of its repeats", () => {
    expect(out.floor!.body).toBe(bodies.floor);
    // By verdict, not just by slug: the entry also logs an empty section, and
    // the first row for the slug was that one, whose `why` is undefined.
    const row = report.find((r) => r.slug === "floor" && r.verdict === "held for rewrite");
    expect(row).toBeDefined();
    expect(String(row!.why)).toContain("words");
  });

  // The control asks the repository's own grader, not a word count of its own:
  // an assertion about "250 words" that counts differently from gradeHydration
  // can pass while the guard it is describing does nothing.
  it("CONTROL: gradeHydration says the word floor is met only with the repeats", async () => {
    const { gradeHydration } = await import("../../../src/lib/content/hydration-grade.ts") as {
      gradeHydration: (e: unknown) => { missing: string[] };
    };
    const grade = (body: string) => gradeHydration({
      slug: "floor", summary: body, references: FLOOR_REFS, images: 0, facts: 0,
    }).missing;
    expect(grade(bodies.floor!)).not.toContain("words");
    const deduped = bodies.floor!.replace(`\n\n## Two\n\n${PAD(1)} ${PAD(2)}`, "");
    expect(grade(deduped)).toContain("words");
  });
});

describe("the batch runs it, before validation and before the judge", () => {
  it("batch.mjs calls dedupe-prose before validate-prose", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(path.join("scripts", "hydrate", "batch.mjs"), "utf8");
    const dedupe = src.indexOf('run("dedupe-prose.mjs"');
    const validate = src.indexOf('run("validate-prose.mjs"');
    expect(dedupe).toBeGreaterThan(-1);
    expect(validate).toBeGreaterThan(-1);
    expect(dedupe).toBeLessThan(validate);
  });
});
