// Phase 2.3 of MANI-PAUSE-AND-RESET: the judge refuses sentences, and until now
// nothing acted on the refusals. A verdict of "fail" held the whole entry, so one
// invented relation in forty sentences cost the other thirty-nine - the same wrong
// unit that prune-unsupported.mjs already fixed for the lexical checks.
//
// Offline by construction: every judge verdict here is a fixture, replayed.
// Nothing calls a model.
import { describe, expect, it, beforeAll } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SCRIPT = path.join(process.cwd(), "scripts", "hydrate", "prune-judged.mjs");
const hash = (text: string) => createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16);

// The marker sits BEFORE the full stop, as every written body in this pipeline
// writes it: "... on Albert Square [1]." These fixtures used "Albert Square.[1]"
// until 1 January 2027, which is why nothing here ever exercised the stripped
// form the judge records - and the script shipped unable to prune a real refusal.
const S = {
  true1: "Manchester Town Hall is a Victorian building on Albert Square [1].",
  true2: "It was designed by Alfred Waterhouse and opened in 1877 [1].",
  true3: "The building is Grade I listed [2].",
  false1: "The screenplay and production were overseen by Burgess throughout 1971 [1].",
  false2: "Alex's parents feign illness to avoid school [1].",
  false3: "The clock tower was relocated to Salford in 1902 [2].",
};

// A refused sentence longer than the 180 characters judge-parse.mjs records.
// judge-parse's verdictsFor clips `sentence` to 180, so the verdict file names
// only a prefix of what the judge was actually asked about. `String.replace`
// with that prefix deletes the first 180 characters and leaves the tail in the
// published body as a fragment - a silent half-edit that every short fixture
// above misses. 212 characters, counted.
const LONG_FALSE = "The commissioning committee resolved in the spring of 1902 that the clock tower "
  + "should be dismantled stone by stone and re-erected beside the river at Salford, a decision "
  + "no surviving minute book records at all [2].";
const CLIPPED_FALSE = LONG_FALSE.slice(0, 180);
// What a prefix-replace would leave standing in the body.
const REMAINDER = LONG_FALSE.slice(180);

type Refusal = { sentence: string; markers: number[]; ok: false; why: string };
const refusal = (sentence: string, why: string): Refusal =>
  ({ sentence, markers: [1], ok: false, why });

const entry = (slug: string, body: string) => ({
  slug, label: slug, body, provider: "mistral",
  sourceText: ["a fetched page"], references: [{ kind: "wikipedia", title: "T" }],
});

const verdict = (slug: string, body: string, refused: Refusal[], sentences: number) => ({
  slug,
  bodyHash: hash(body),
  judgedBy: "gemini",
  writtenBy: "mistral",
  sentences,
  refusedSentences: refused,
  verdict: refused.length === 0 ? "pass" : "fail",
});

// Six refused sentences, so a five-item sample leaves one behind.
const MANY_REFUSED = [
  "The first invented relation was asserted here [1].",
  "The second invented relation was asserted here [1].",
  "The third invented relation was asserted here [1].",
  "The fourth invented relation was asserted here [1].",
  "The fifth invented relation was asserted here [1].",
  "The sixth invented relation was asserted here [1].",
];

// A body that meets the layer 1 floors, where one sentence carries the only
// citation of reference 12. The numbers below were read off gradeHydration, the
// repository's own grader: with the sentence, 12 distinct cited sources and no
// floor missing; without it, 11 and "citedReferences" missing.
// Over eight words, so sentencesOf returns it from a heading line as well as
// from prose - which is exactly the collision the heading skip exists for.
const HEADING_TEXT = "The clock tower was rebuilt by the corporation in the spring of 1902 [2].";
const FLOOR_SENTENCE = "The clock tower was relocated to Salford in 1902 [12].";
const para = (n: number, m: number) =>
  `This is paragraph ${n} of the fixture and it carries enough ordinary words to `
  + `count toward the word floor without saying anything about the world at all [${m}].`;
const FLOOR_BODY = [
  "The subject is a fixture used only to measure the floors [1].", "",
  "## One", "", para(1, 2), "",
  "## Two", "", `${para(2, 3)} ${para(3, 4)}`, "",
  "## Three", "", `${para(4, 5)} ${para(5, 6)}`, "",
  "## Four", "", `${para(6, 7)} ${para(7, 8)} ${para(8, 9)} ${para(9, 10)} ${para(10, 11)} ${FLOOR_SENTENCE}`, "",
].join("\n");
const FLOOR_REFS = Array.from({ length: 14 }, (_, i) => ({
  kind: "wikipedia", title: `T${i + 1}`, url: `https://example.org/${i + 1}`,
  publisher: "P", accessed: "2027-01-01",
}));

let out: Record<string, { body: string }>;
let report: Array<Record<string, unknown>>;
const bodies: Record<string, string> = {};

beforeAll(() => {
  const dir = mkdtempSync(path.join(tmpdir(), "mani-prune-judged-"));

  // One refusal in four sentences: 25%, under the third, so it is pruned.
  bodies.pruned = [S.true1, S.true2, S.true3, S.false1].join(" ");
  // Three refusals in four: 75%, over the third, so the entry is held whole.
  bodies.held = [S.true1, S.false1, S.false2, S.false3].join(" ");
  // No refusals at all.
  bodies.clean = [S.true1, S.true2, S.true3].join(" ");
  // A refusal that empties its own section.
  bodies.section = `${S.true1} ${S.true2}\n\n## Later\n\n${S.false3}`;
  // A verdict that was written against different text.
  bodies.stale = [S.true1, S.true2, S.true3, S.false1].join(" ");
  // Exactly one third refused: two of six, the boundary the guard allows.
  bodies.boundary = [S.true1, S.true2, S.true3, S.true1, S.false1, S.false2].join(" ");
  // Six refusals in twenty-one sentences: 28%, under the third, and more than a
  // five-item sample. Every refused sentence cites [1], which other sentences
  // also cite, so no floor is lost by removing them.
  bodies.many = [
    ...Array.from({ length: 15 }, (_, i) => `Supported sentence number ${i + 1} about the subject [1].`),
    ...MANY_REFUSED,
  ].join(" ");
  // A refusal list that also carries an ok:true row, which must survive.
  bodies.mixed = [S.true1, S.true2, S.true3, S.false1].join(" ");
  // Two sections, and only the second is emptied. The first heading must stay.
  bodies.twoSections = `${S.true1}\n\n## Kept\n\n${S.true2}\n\n## Emptied\n\n${S.false3}`;
  // Meets the cited-references floor only because of the sentence that is
  // refused: pruning it would take distinct cited sources from 12 to 11. Verified
  // against the repository's own grader, not assumed.
  bodies.floor = FLOOR_BODY;
  // One refusal in four, but the refusal names only the first 180 characters of
  // a 212-character sentence, exactly as judge-parse.mjs records it.
  // Multi-paragraph on purpose: with the refusal on its own line, a guard that
  // asked whether EVERY line contains it would read false on the blank line and
  // never fire. One line would have made `some` and `every` the same thing.
  bodies.clipped = `${S.true1} ${S.true2}\n\n${S.true3} ${LONG_FALSE}`;
  // The clipped prefix appears as a SUBSTRING on the first line and as a whole
  // sentence on the third. The partial guard therefore does not fire, and the
  // line the cut lands on is decided by the match test: a substring match edits
  // the wrong line and leaves a fragment, a whole-sentence match edits the
  // right one.
  // The first paragraph quotes the sentence, so the text is present but bounded
  // by quotation marks rather than whitespace: a substring match, not a whole
  // sentence. The second paragraph asserts it. The first fixture here put only
  // the opening 120 characters on the first line, which both match tests agreed
  // about, so it could not tell them apart.
  bodies.twoLines = `${S.true1} One account runs: "${LONG_FALSE}".`
    + `\n\n${S.true2} ${LONG_FALSE}`;
  // The shape the judge ACTUALLY records. judge-items.mjs strips the citation
  // markers before putting a claim to the judge - "... in 2004 [1]." becomes
  // "... in 2004 ." - and judge-parse.mjs recorded that stripped form as the
  // sentence. The body still has the marker, so the refusal never matched and
  // every real refusal was logged as "refusal did not match the body". Measured
  // on 1 January 2027 against hetain-patel: 3 refusals, 0 applied, the script a
  // no-op on real data while 49 pins were green, because every fixture here used
  // the raw body text as the refusal.
  bodies.stripped = `${S.true1} ${S.true2}\n\n## Later\n\n${S.true3} ${S.false1}`;
  // The refusal as recorded differs from the body only in case.
  bodies.casing = `${S.true1} ${S.true2}\n\n## Later\n\n${S.true3} ${S.false1}`;
  // A heading long enough that sentencesOf returns it as a sentence - over eight
  // words - whose text is also the refused sentence. The heading must survive;
  // only the sentence in the prose is cut.
  bodies.heading = `${S.true1}\n\n## ${HEADING_TEXT}\n\n${S.true2} ${HEADING_TEXT} ${S.true3}`;
  // A verdict of "fail" whose refusals this script cannot read. The four
  // b2-judge-*.json files written before Phase 2.4 carry `refusedExamples`
  // capped at five rows instead of `refusedSentences`, and one of them records
  // "5 of 182 refused" for an entry a second judge refused 53 sentences on.
  bodies.legacy = [S.true1, S.true2, S.true3, S.false1].join(" ");
  // The same shape with the right field name but no rows at all.
  bodies.failNoRows = [S.true1, S.true2, S.true3, S.false1].join(" ");
  // The judge never answered for one item. Acting on the rest would delete a
  // sentence on the strength of a reply the parser could not read.
  bodies.incomplete = [S.true1, S.true2, S.true3, S.false1].join(" ");
  // Nine sentences, two refusals - 22%, under the share guard, so only the
  // unanswered row can hold it. The first fixture here used four sentences and
  // passed for the wrong reason: 2 of 4 is over a third and the share guard was
  // doing the work.
  bodies.unansweredRow = [
    ...Array.from({ length: 7 }, (_, i) => `Supported line number ${i + 1} about the subject [1].`),
    S.false1, S.false2,
  ].join(" ");

  const prose = Object.entries(bodies).map(([slug, body]) => (slug === "floor"
    ? { ...entry(slug, body), references: FLOOR_REFS }
    : entry(slug, body)));
  const judged: Record<string, unknown> = {
    pruned: verdict("pruned", bodies.pruned, [refusal(S.false1, "that Burgess oversaw it")], 4),
    held: verdict("held", bodies.held, [
      refusal(S.false1, "that Burgess oversaw it"),
      refusal(S.false2, "that the parents feign illness"),
      refusal(S.false3, "that the tower was relocated"),
    ], 4),
    clean: verdict("clean", bodies.clean, [], 3),
    section: verdict("section", bodies.section, [refusal(S.false3, "that the tower was relocated")], 3),
    // Hashed against text that is not the body in prose.json.
    stale: { ...verdict("stale", "some other body entirely", [refusal(S.false1, "stale")], 4) },
    many: verdict("many", bodies.many, MANY_REFUSED.map((x) => refusal(x, "an invented relation")), 21),
    mixed: {
      ...verdict("mixed", bodies.mixed, [refusal(S.false1, "that Burgess oversaw it")], 4),
      // The second row is ok:true - judged and accepted. A stage that prunes
      // every row in the list regardless would delete a supported sentence.
      refusedSentences: [
        refusal(S.false1, "that Burgess oversaw it"),
        { sentence: S.true2, markers: [1], ok: true, why: "supported" },
      ],
    },
    twoSections: verdict("twoSections", bodies.twoSections, [refusal(S.false3, "that the tower was relocated")], 3),
    floor: verdict("floor", bodies.floor, [refusal(FLOOR_SENTENCE, "that the tower was relocated")], 12),
    incomplete: {
      ...verdict("incomplete", bodies.incomplete, [refusal(S.false1, "that Burgess oversaw it")], 4),
      verdict: "incomplete",
      unanswered: 1,
    },
    unansweredRow: {
      ...verdict("unansweredRow", bodies.unansweredRow, [refusal(S.false1, "that Burgess oversaw it")], 4),
      // A "fail" that carries an item the judge never answered. The verdict
      // string alone would let this through.
      sentences: 9,
      refusedSentences: [
        refusal(S.false1, "that Burgess oversaw it"),
        { sentence: S.false2, markers: [1], ok: false, why: "the judge did not answer for this item", unanswered: true },
      ],
    },
    legacy: {
      slug: "legacy", bodyHash: hash(bodies.legacy), judgedBy: "gemini", writtenBy: "openrouter",
      sentences: 4, verdict: "fail",
      // The pre-2.4 field name, and capped: five rows whatever the real count.
      refusedExamples: [refusal(S.false1, "that Burgess oversaw it")],
    },
    failNoRows: {
      ...verdict("failNoRows", bodies.failNoRows, [], 4),
      verdict: "fail",
    },
    casing: verdict("casing", bodies.casing,
      [refusal(S.false1.toUpperCase(), "that Burgess oversaw it")], 4),
    heading: verdict("heading", bodies.heading,
      [refusal(HEADING_TEXT, "that the corporation rebuilt it")], 4),
    stripped: verdict("stripped", bodies.stripped, [
      // Exactly what judge-prose writes: the marker gone, the space before the
      // full stop left behind.
      { sentence: S.false1.replace(/\[\d+\]/g, "").replace(/\s+\./, " ."), markers: [1], ok: false,
        why: "that Burgess oversaw it" },
    ], 4),
    clipped: verdict("clipped", bodies.clipped,
      [refusal(CLIPPED_FALSE, "no minute book records the decision")], 4),
    twoLines: verdict("twoLines", bodies.twoLines,
      [refusal(LONG_FALSE, "no minute book records the decision")], 4),
    boundary: verdict("boundary", bodies.boundary, [
      refusal(S.false1, "that Burgess oversaw it"),
      refusal(S.false2, "that the parents feign illness"),
    ], 6),
  };

  const p = (n: string) => path.join(dir, n);
  writeFileSync(p("prose.json"), JSON.stringify(prose));
  writeFileSync(p("judged.json"), JSON.stringify(judged));
  execFileSync(process.execPath, [SCRIPT, p("prose.json"), p("judged.json"), p("out.json"),
    "--report", p("report.json")], { cwd: dir, encoding: "utf8" });

  const rows = JSON.parse(readFileSync(p("out.json"), "utf8")) as Array<{ slug: string; body: string }>;
  out = Object.fromEntries(rows.map((r) => [r.slug, r]));
  report = JSON.parse(readFileSync(p("report.json"), "utf8"));
});

describe("the script exists and is the real one", () => {
  it("is on disk at the path the pipeline would call", () => {
    expect(existsSync(SCRIPT)).toBe(true);
  });

  it("wrote a row for every entry it was given", () => {
    expect(Object.keys(out).sort()).toEqual(
      ["boundary", "casing", "clean", "clipped", "failNoRows", "floor", "heading",
        "held", "incomplete", "legacy", "many", "mixed", "pruned", "section",
        "stale", "stripped", "twoLines", "twoSections", "unansweredRow"],
    );
  });
});

describe("a refused sentence is removed and the rest of the entry survives", () => {
  it("the falsehood is gone", () => {
    expect(out.pruned!.body).not.toContain("overseen by Burgess");
  });

  it("the three supported sentences are still there", () => {
    for (const s of [S.true1, S.true2, S.true3]) expect(out.pruned!.body).toContain(s);
  });

  it("the report names the removal and the judge's reason", () => {
    const row = report.find((r) => r.slug === "pruned" && r.verdict === "removed");
    expect(row).toBeDefined();
    expect(String(row!.why)).toContain("Burgess oversaw it");
  });

  it("the entry carries the hash of the body that is now published", () => {
    expect(out.pruned!.body).toBeTruthy();
    expect((out.pruned as unknown as { judgedBodyHash: string }).judgedBodyHash)
      .toBe(hash(out.pruned!.body));
  });

  it("and that hash is not the one the judge read", () => {
    // Otherwise the verdict would be bound to text that no longer exists.
    expect((out.pruned as unknown as { judgedBodyHash: string }).judgedBodyHash)
      .not.toBe(hash(bodies.pruned!));
  });
});

describe("the share guard", () => {
  it("holds an entry where more than a third is refused", () => {
    expect(out.held!.body).toBe(bodies.held);
  });

  it("says why it was held, with the count", () => {
    const row = report.find((r) => r.slug === "held" && r.verdict === "held for rewrite");
    expect(row).toBeDefined();
    expect(row!.refused).toBe(3);
    expect(row!.of).toBe(4);
  });

  it("BOUNDARY: exactly one third refused is still pruned", () => {
    expect(out.boundary!.body).not.toContain("overseen by Burgess");
    expect(out.boundary!.body).toContain(S.true2);
  });
});

describe("controls", () => {
  it("CONTROL: an entry with no refusals is byte-identical", () => {
    expect(out.clean!.body).toBe(bodies.clean);
  });

  it("CONTROL: a verdict hashed against different text is not applied", () => {
    expect(out.stale!.body).toBe(bodies.stale);
  });

  it("CONTROL: and the stale verdict is reported, not dropped silently", () => {
    const row = report.find((r) => r.slug === "stale");
    expect(row).toBeDefined();
    expect(String(row!.verdict)).toContain("stale");
  });
});

describe("an emptied section does not ship as a bare heading", () => {
  it("drops the heading with its only sentence", () => {
    expect(out.section!.body).not.toContain("relocated to Salford");
    expect(out.section!.body).not.toContain("## Later");
  });

  it("keeps the section that still has prose", () => {
    expect(out.section!.body).toContain(S.true1);
  });
});

describe("every refusal is acted on, not a sample of them", () => {
  it.each(MANY_REFUSED)("removes %s", (sentence) => {
    expect(out.many!.body).not.toContain(sentence);
  });

  it("keeps all fifteen supported sentences", () => {
    for (let i = 1; i <= 15; i += 1) {
      expect(out.many!.body).toContain(`Supported sentence number ${i} about the subject [1].`);
    }
  });
});

describe("a judged-and-accepted sentence is not pruned with the refused ones", () => {
  it("CONTROL: the ok:true row survives", () => {
    expect(out.mixed!.body).toContain(S.true2);
  });

  it("and the refused row in the same list is gone", () => {
    expect(out.mixed!.body).not.toContain("overseen by Burgess");
  });
});

describe("a heading over a section that still has prose is kept", () => {
  it("CONTROL: the kept heading is still there", () => {
    expect(out.twoSections!.body).toContain("## Kept");
  });

  it("the emptied heading is gone", () => {
    expect(out.twoSections!.body).not.toContain("## Emptied");
  });

  it("the paragraph breaks survive, so the body is still prose", () => {
    // Splitting the body on blank lines and rejoining on single ones flattens
    // every paragraph into one block: the text reads the same in a diff and
    // renders as a wall.
    expect(out.twoSections!.body).toContain(`${S.true1}\n\n## Kept\n\n${S.true2}`);
  });
});

describe("a floor the body already met is not traded away", () => {
  it("holds the entry whole rather than losing a cited reference", () => {
    expect(out.floor!.body).toBe(FLOOR_BODY);
  });

  it("says which floor it would have lost", () => {
    const row = report.find((r) => r.slug === "floor" && r.verdict === "held for rewrite");
    expect(row).toBeDefined();
    expect(String(row!.why)).toContain("citedReferences");
  });
});

describe("the stage is wired into the batch", () => {
  it("batch.mjs calls prune-judged.mjs", () => {
    // A literal source match, not an import: a stage that is written and never
    // called is a stage that does nothing, and nothing else here would notice.
    const batch = readFileSync(path.join(process.cwd(), "scripts", "hydrate", "batch.mjs"), "utf8");
    expect(batch).toContain('run("prune-judged.mjs"');
  });

  it("and re-validates afterwards, so the ready list reflects the pruned bodies", () => {
    const batch = readFileSync(path.join(process.cwd(), "scripts", "hydrate", "batch.mjs"), "utf8");
    const afterPrune = batch.slice(batch.indexOf('run("prune-judged.mjs"'));
    expect(afterPrune).toContain('run("validate-prose.mjs"');
    expect(afterPrune.indexOf("const ready =")).toBeGreaterThan(afterPrune.indexOf('run("validate-prose.mjs"'));
  });
});

describe("silence from the judge is not a judgement", () => {
  it('does not act on a verdict of "incomplete"', () => {
    expect(out.incomplete!.body).toBe(bodies.incomplete);
  });

  it("says why, naming the unanswered item", () => {
    const row = report.find((r) => r.slug === "incomplete");
    expect(row).toBeDefined();
    expect(String(row!.verdict)).toContain("incomplete");
  });

  it("does not act on a refusal list carrying an unanswered row, whatever the verdict says", () => {
    expect(out.unansweredRow!.body).toBe(bodies.unansweredRow);
  });

  it("CONTROL: the share guard is not what held it - two of nine is under a third", () => {
    // Proves the guard under test is the unanswered row. bodies.many is the same
    // shape with no unanswered row and six refusals in twenty-one, and is pruned.
    expect(out.many!.body).not.toContain("The first invented relation");
  });
});

// A refusal that names only part of a sentence must not be applied in part. The
// first version of this script matched the clipped prefix with `includes` -
// which is true, because the prefix IS in the line - and then removed it with
// `replace`, leaving "no surviving minute book records at all [2]." standing on
// its own in a body that had just been approved.
describe("a refusal that names only a prefix of the sentence is not half-applied", () => {
  // The clip falls mid-word - "a decision no surviv" | "ing minute book..." - so
  // the remainder is computed from the constant, never typed out. The first
  // version of these two pins guessed at a word boundary and therefore passed
  // against the broken script: neither the prefix nor the guessed tail was in
  // the half-edited body.
  it("leaves no fragment: the sentence is wholly there or wholly gone", () => {
    const body = out.clipped!.body;
    expect(body.includes(CLIPPED_FALSE)).toBe(body.includes(REMAINDER));
  });

  // Held, so the body is untouched: the full sentence is still there, tail and
  // all. The defect was a body carrying the tail WITHOUT its head, which the pin
  // above rules out either way.
  it("holds the entry whole rather than editing it on a partial match", () => {
    expect(out.clipped!.body).toContain(LONG_FALSE);
    expect(out.clipped!.body).toBe(bodies.clipped);
  });

  it("keeps the three supported sentences whichever way it resolves", () => {
    for (const s of [S.true1, S.true2, S.true3]) expect(out.clipped!.body).toContain(s);
  });

  it("says in the report that the refusal did not name a whole sentence", () => {
    const row = report.find((r) => r.slug === "clipped");
    expect(row).toBeTruthy();
    expect(String(row!.verdict)).toMatch(/whole sentence/);
  });

  it("the fixture really is longer than the clip, or this proves nothing", () => {
    expect(LONG_FALSE.length).toBeGreaterThan(180);
    expect(CLIPPED_FALSE.length).toBe(180);
    expect(LONG_FALSE.startsWith(CLIPPED_FALSE)).toBe(true);
    expect(REMAINDER.length).toBeGreaterThan(20);
    expect(CLIPPED_FALSE + REMAINDER).toBe(LONG_FALSE);
  });
});

// The clip is the cause, not the symptom: judge-parse.mjs records what the
// downstream stage will act on, so it must record the sentence the judge was
// asked about, whole.
describe("judge-parse records the full sentence it judged", () => {
  it("does not clip the sentence it writes into the verdict", async () => {
    const { verdictsFor } = await import(
      pathToFileURL(path.join(process.cwd(), "scripts", "hydrate", "judge-parse.mjs")).href
    ) as { verdictsFor: (text: string, batch: Array<{ sentence: string; markers: number[] }>) =>
      { verdicts: Array<{ sentence: string }> } };
    const { verdicts } = verdictsFor("1: NO - invented", [{ sentence: LONG_FALSE, markers: [2] }]);
    expect(verdicts[0]!.sentence).toBe(LONG_FALSE);
  });
});

// The cut must land on the line that holds the whole sentence, not on the first
// line that merely contains its text. Both lines contain the refusal's opening
// 120 characters; only the second ends it.
describe("the cut lands on the line holding the whole sentence", () => {
  // The quotation on the first line stays: it is not the assertion the judge
  // refused, and this script never rewrites, it only removes the sentence the
  // verdict names. So the pin is per paragraph, not over the whole body.
  it("removed the sentence from the second paragraph", () => {
    const paras = out.twoLines!.body.split("\n\n");
    expect(paras[paras.length - 1]).not.toContain(LONG_FALSE);
    expect(paras[paras.length - 1]).toContain(S.true2);
  });

  it("left the first paragraph exactly as it was", () => {
    const first = bodies.twoLines!.split("\n\n")[0]!;
    expect(out.twoLines!.body.split("\n\n")[0]).toBe(first);
  });

  it("CONTROL: both paragraphs contain the sentence, only the second as a sentence", () => {
    const paras = bodies.twoLines!.split("\n\n");
    expect(paras).toHaveLength(2);
    for (const para of paras) expect(para).toContain(LONG_FALSE);
    // Quoted on the first line: the character before it is a quotation mark.
    expect(paras[0]).toContain(`"${LONG_FALSE}"`);
    // Whitespace-bounded on the second.
    expect(paras[1]).toContain(` ${LONG_FALSE}`);
    expect(paras[1]!.endsWith(LONG_FALSE)).toBe(true);
  });
});

// A verdict of "fail" whose refusals cannot be read is not a clean entry. The
// script read only `refusedSentences`, so a pre-2.4 file carrying
// `refusedExamples` - capped at five rows - produced an empty list, fell through
// the "nothing to prune" path, and stamped the body as judged with every refused
// sentence still in it.
describe("a failing verdict with no readable refusals is held, not passed", () => {
  it("holds an entry whose refusals are under the capped pre-2.4 field name", () => {
    expect(out.legacy!.body).toBe(bodies.legacy);
    expect(out.legacy!.body).toContain(S.false1);
  });

  it("does not stamp that entry as judged", () => {
    expect((out.legacy as { judgedBodyHash?: string }).judgedBodyHash).toBeUndefined();
  });

  it("says why in the report", () => {
    const row = report.find((r) => r.slug === "legacy");
    expect(row).toBeTruthy();
    expect(String(row!.verdict)).toMatch(/refusal|unreadable|not applied|held/i);
  });

  it("holds a failing verdict that carries no rows at all", () => {
    expect(out.failNoRows!.body).toBe(bodies.failNoRows);
    expect((out.failNoRows as { judgedBodyHash?: string }).judgedBodyHash).toBeUndefined();
  });

  it("CONTROL: a passing verdict with no rows is still passed through and stamped", () => {
    expect(out.clean!.body).toBe(bodies.clean);
    expect((out.clean as { judgedBodyHash?: string }).judgedBodyHash).toBeTruthy();
  });
});

// The refusal as the pipeline really records it: markers stripped. Nothing else
// in this file used that form, which is why the script shipped unable to prune a
// single real refusal.
describe("a refusal recorded without its citation markers still matches the body", () => {
  const RECORDED = S.false1.replace(/\[\d+\]/g, "").replace(/\s+\./, " .");

  it("CONTROL: the recorded form is not the body's text", () => {
    expect(RECORDED).not.toBe(S.false1);
    expect(bodies.stripped).not.toContain(RECORDED);
    expect(bodies.stripped).toContain(S.false1);
  });

  it("removes the sentence the judge refused", () => {
    expect(out.stripped!.body).not.toContain("overseen by Burgess");
  });

  it("removes the marker with it, leaving no orphan citation", () => {
    expect(out.stripped!.body).not.toMatch(/\s\[1\]\.\s*$/);
    expect(out.stripped!.body.trim().endsWith(S.true3)).toBe(true);
  });

  it("keeps the supported sentences", () => {
    for (const x of [S.true1, S.true2, S.true3]) expect(out.stripped!.body).toContain(x);
  });

  it("reports it as removed, not as unmatched", () => {
    const rows = report.filter((r) => r.slug === "stripped");
    expect(rows.map((r) => r.verdict)).toContain("removed");
    expect(rows.map((r) => r.verdict)).not.toContain("refusal did not match the body");
  });
});

// Two more the mutation round asked for: dropping the lower-casing and matching
// a refusal against a heading both left every pin above green.
describe("matching is case-insensitive, and never cuts a heading", () => {
  it("removes a sentence the judge reported back in a different case", () => {
    expect(out.casing!.body).not.toContain("overseen by Burgess");
    for (const x of [S.true1, S.true2, S.true3]) expect(out.casing!.body).toContain(x);
  });

  it("CONTROL: the recorded refusal really is in a different case", () => {
    expect(S.false1.toUpperCase()).not.toBe(S.false1);
  });

  it("cuts the sentence in the prose and leaves the heading standing", () => {
    expect(out.heading!.body).toContain(`## ${HEADING_TEXT}`);
    const prose = out.heading!.body.split("\n").filter((l) => !l.startsWith("#")).join(" ");
    expect(prose).not.toContain(HEADING_TEXT);
    expect(prose).toContain(S.true2);
    expect(prose).toContain(S.true3);
  });

  it("CONTROL: the heading text is long enough to be read as a sentence", () => {
    expect(HEADING_TEXT.replace(/\[\d+\]/, "").split(/\s+/).filter(Boolean).length)
      .toBeGreaterThan(8);
  });
});
