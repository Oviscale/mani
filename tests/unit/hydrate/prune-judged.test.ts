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

const SCRIPT = path.join(process.cwd(), "scripts", "hydrate", "prune-judged.mjs");
const hash = (text: string) => createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16);

const S = {
  true1: "Manchester Town Hall is a Victorian building on Albert Square.[1]",
  true2: "It was designed by Alfred Waterhouse and opened in 1877.[1]",
  true3: "The building is Grade I listed.[2]",
  false1: "The screenplay and production were overseen by Burgess throughout 1971.[1]",
  false2: "Alex's parents feign illness to avoid school.[1]",
  false3: "The clock tower was relocated to Salford in 1902.[2]",
};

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
  "The first invented relation was asserted here.[1]",
  "The second invented relation was asserted here.[1]",
  "The third invented relation was asserted here.[1]",
  "The fourth invented relation was asserted here.[1]",
  "The fifth invented relation was asserted here.[1]",
  "The sixth invented relation was asserted here.[1]",
];

// A body that meets the layer 1 floors, where one sentence carries the only
// citation of reference 12. The numbers below were read off gradeHydration, the
// repository's own grader: with the sentence, 12 distinct cited sources and no
// floor missing; without it, 11 and "citedReferences" missing.
const FLOOR_SENTENCE = "The clock tower was relocated to Salford in 1902.[12]";
const para = (n: number, m: number) =>
  `This is paragraph ${n} of the fixture and it carries enough ordinary words to `
  + `count toward the word floor without saying anything about the world at all.[${m}]`;
const FLOOR_BODY = [
  "The subject is a fixture used only to measure the floors.[1]", "",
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
    ...Array.from({ length: 15 }, (_, i) => `Supported sentence number ${i + 1} about the subject.[1]`),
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
  // The judge never answered for one item. Acting on the rest would delete a
  // sentence on the strength of a reply the parser could not read.
  bodies.incomplete = [S.true1, S.true2, S.true3, S.false1].join(" ");
  // Nine sentences, two refusals - 22%, under the share guard, so only the
  // unanswered row can hold it. The first fixture here used four sentences and
  // passed for the wrong reason: 2 of 4 is over a third and the share guard was
  // doing the work.
  bodies.unansweredRow = [
    ...Array.from({ length: 7 }, (_, i) => `Supported line number ${i + 1} about the subject.[1]`),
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
      ["boundary", "clean", "floor", "held", "incomplete", "many", "mixed", "pruned",
        "section", "stale", "twoSections", "unansweredRow"],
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
      expect(out.many!.body).toContain(`Supported sentence number ${i} about the subject.[1]`);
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
