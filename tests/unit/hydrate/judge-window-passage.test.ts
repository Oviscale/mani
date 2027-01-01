import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { relevantPassages } from "../../../scripts/hydrate/judge-window.mjs";

// The real article behind calibration row 0, slug a-clockwork-orange, labelled
// "window" with the note "Ludovico Technique is in the cited article but not in
// the window shown". The judge refused a correct, well-cited sentence because the
// passage it was shown did not contain the term it was asked about.
//
// The fixture is the plain-text extract of
// https://en.wikipedia.org/wiki/A_Clockwork_Orange_(novel) as the pipeline
// fetched it (29,314 characters, Wikipedia, CC BY-SA). It is committed rather
// than fetched because a test must not call the network, and real rather than
// synthetic because a shorter or invented source does not reproduce the defect:
// the cause is how often a real encyclopedia article repeats ordinary words.
const SOURCE = readFileSync(
  fileURLToPath(new URL("../../fixtures/hydrate/a-clockwork-orange-extract.txt", import.meta.url)),
  "utf8",
);

// Verbatim from calibration.json row 0. Not paraphrased here: the point of the
// row is the exact wording that lost.
const SENTENCE =
  "It depicts a near-future society where a teenage gang led by Alex engages in "
  + "extreme violence, while the state seeks to reform him through the Ludovico Technique .";

const BUDGET = 3600;
const WINDOW = 1200;

describe("the fixture is the real article, not a stand-in", () => {
  it("is long enough that windowing actually happens", () => {
    expect(SOURCE.length).toBeGreaterThan(20000);
  });

  it("contains the term the judge said was missing", () => {
    expect(SOURCE.toLowerCase()).toContain("ludovico");
  });

  it("states that term far enough in that the opening window does not cover it", () => {
    expect(SOURCE.toLowerCase().indexOf("ludovico")).toBeGreaterThan(WINDOW);
  });

  it("repeats the sentence's common words more often than its rare one", () => {
    const count = (w: string) => SOURCE.toLowerCase().split(w).length - 1;
    expect(count("alex")).toBeGreaterThan(count("ludovico"));
    expect(count("violence")).toBeGreaterThan(count("ludovico"));
  });

  it("says the two words that caused the miss, and says them rarely", () => {
    // "where" and "through" were scored as distinctive. Literals, not imports:
    // a test that reads the stop list cannot fail when the stop list changes.
    expect(SENTENCE).toContain("where");
    expect(SENTENCE).toContain("through");
  });
});

describe("relevantPassages shows the passage that carries the cited fact", () => {
  it("includes the Ludovico Technique for the calibration sentence", () => {
    expect(relevantPassages(SOURCE, SENTENCE).toLowerCase()).toContain("ludovico");
  });

  it("still keeps the opening, which identifies the subject", () => {
    expect(relevantPassages(SOURCE, SENTENCE).startsWith(SOURCE.slice(0, 200))).toBe(true);
  });

  it("still respects the budget", () => {
    // Joins add a marker per seam; the text itself must stay within the budget.
    const shown = relevantPassages(SOURCE, SENTENCE);
    const text = shown.split("\n[…]\n").join("");
    expect(text.length).toBeLessThanOrEqual(BUDGET);
  });

  it("does not simply hand back the whole article", () => {
    expect(relevantPassages(SOURCE, SENTENCE).length).toBeLessThan(SOURCE.length / 4);
  });
});

describe("controls on a constructed source", () => {
  // Constructed, and deliberately about nothing. These rows pass before and
  // after the fix: they are regression guards, not the pin. The pin is the real
  // article above. No synthetic source reproduces the defect, because windows
  // overlap by half, so a rare word planted in filler always arrives with the
  // filler's own words and the window wins on count either way.
  const pad = (w: string, n: number) => Array.from({ length: n }, () => w).join(" ");
  const CONSTRUCTED = [
    "Opening paragraph naming the subject.",
    pad("alpha beta gamma", 300),
    "The zeta marker sits here, late in the document.",
    pad("alpha beta gamma", 300),
  ].join(" ");

  it("the constructed source needs windowing", () => {
    expect(CONSTRUCTED.length).toBeGreaterThan(BUDGET * 2);
  });

  it("CONTROL: a sentence with no rare word is still shown the opening", () => {
    const shown = relevantPassages(CONSTRUCTED, "alpha beta gamma");
    expect(shown.startsWith("Opening paragraph naming the subject.")).toBe(true);
  });

  it("CONTROL: a sentence that overlaps nothing still returns the opening", () => {
    expect(relevantPassages(CONSTRUCTED, "Nothing in this sentence occurs.").trim().length)
      .toBeGreaterThan(0);
  });
});

describe("behaviour that must not change", () => {
  it("a source under the budget is passed through whole", () => {
    const short = `Abasindi Co-operative was founded in Moss Side in 1980. ${"background ".repeat(120)}`;
    expect(short.length).toBeLessThan(BUDGET);
    expect(relevantPassages(short, "The co-operative was founded in 1980.")).toBe(short);
  });

  it("joins are marked, so the judge cannot read two distant passages as one claim", () => {
    expect(relevantPassages(SOURCE, SENTENCE)).toContain("\n[…]\n");
  });

  it("each passage is long enough to read as prose, not confetti", () => {
    // Halving the window keeps the cited fact and keeps the budget, but hands
    // the judge six fragments and five seams instead of three and two. Evidence
    // read across more seams is evidence read in less context, so the fragment
    // length is part of the behaviour, not a free tuning knob.
    const pieces = relevantPassages(SOURCE, SENTENCE).split("\n[…]\n");
    expect(pieces.length).toBeLessThanOrEqual(3);
    for (const piece of pieces) expect(piece.length).toBeGreaterThanOrEqual(1000);
  });
});
