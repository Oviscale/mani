// Editorial filler must be refused by the validator, not by the judge.
//
// Phase 2.1 of MANI-PAUSE-AND-RESET. Of 25 hand-labelled judge refusals, 17 were
// correct, and six of those were the same defect: a sentence asserting an
// interpretation that no cited source states. They are the cheapest class to fix,
// because they are recognisable by phrasing and do not need a model to spot.
//
// The six, verbatim from the calibration:
//   "The novel explores themes of free will, state control, and the consequences
//    of unchecked violence"
//   "After completing her education, she pursued a Bachelor of Arts..."
//   "Her academic journey reflects a blend of formal education and early exposure
//    to creative fields"
//   "Azad's professional career began with her role as Padma Patil..."
//   "...maintaining its academic reputation through various expansions"
//   "These additions reflect the school's commitment to providing comprehensive
//    facilities for its students"
//
// Sending these to a model costs a call and a judge slot to learn something a
// regular expression already knows.
import { describe, expect, it } from "vitest";
import { check } from "../../../scripts/hydrate/validate-prose.mjs";

const SOURCE = "Altrincham Grammar School for Boys is a grammar school in Altrincham, Greater "
  + "Manchester. It was founded in 1912 as Altrincham County High School for Boys. The school "
  + "was granted Language College status in 2003. Afshan Azad is a British actress. She studied "
  + "AS-level subjects at Xaverian College and went on to graduate from the University of Salford.";

const entryWith = (sentence: string) => ({
  slug: "fixture",
  body: `${sentence}[1]`,
  references: [{ kind: "wikipedia", title: "T", url: "https://example.org/a", publisher: "P", accessed: "2027-01-01" }],
  sourceText: [SOURCE],
});

// Four of the six. Each is interpretation by shape: whatever fills the blanks,
// the sentence asserts a significance a source cannot state as such.
const FILLER = [
  "After completing her education, she pursued a Bachelor of Arts in Journalism and Design at the University of Salford",
  "Her academic journey reflects a blend of formal education and early exposure to creative fields",
  "The school has evolved from its early days as Altrincham County High School for Boys into its current form, maintaining its academic reputation through various expansions",
  "These additions reflect the school's commitment to providing comprehensive facilities for its students",
];

// The other two of the six are NOT the validator's to catch, and a first attempt
// at this banned them anyway. The calibration's own notes say why: row 2 is wrong
// because "the source states no themes", and row 19 because "the source says she
// is known for the role, not that her career began with it". The defect is an
// inverted relation, not a phrase, and banning the phrase refused accurate prose
// elsewhere in the corpus - see ALSO_NOT_FILLER below.
const JUDGE_NOT_VALIDATOR = [
  "The novel explores themes of free will, state control, and the consequences of unchecked violence",
  "Azad's professional career began with her role as Padma Patil in the Harry Potter film series",
];

// Real sentences from the same corpus, supported by their cited pages, that the
// removed patterns had refused.
const ALSO_NOT_FILLER = [
  "Tom Brady's rugby career began with Sale Sharks, a professional club in Trafford",
  "30 is Adele's fourth studio album, released in 2021, and explores themes of motherhood, divorce, and personal growth",
];

// Real prose from the same subjects, stating only what the source states.
const REAL = [
  "Altrincham Grammar School for Boys was founded in 1912 as Altrincham County High School for Boys",
  "The school was granted Language College status in 2003",
  "Afshan Azad studied AS-level subjects at Xaverian College",
  "Azad graduated from the University of Salford",
  "Azad is a British actress, model and media personality",
];

describe("editorial filler", () => {
  it.each(FILLER)("is refused: %s", (sentence) => {
    expect(check(entryWith(sentence)).bannedPhrases.length).toBeGreaterThan(0);
  });

  it.each(JUDGE_NOT_VALIDATOR)("is left to the judge, because the defect is a relation: %s", (sentence) => {
    // Asserted as NOT refused, on purpose. If a later change bans these phrases
    // again, this fails and sends the reader to the reasoning above rather than
    // letting a regex quietly take on work it cannot do.
    expect(check(entryWith(sentence)).bannedPhrases).toEqual([]);
  });

  it.each(ALSO_NOT_FILLER)("CONTROL - accurate prose using those phrases is not refused: %s", (sentence) => {
    expect(check(entryWith(sentence)).bannedPhrases).toEqual([]);
  });

  it.each(REAL)("CONTROL - real prose is not refused: %s", (sentence) => {
    // Must-fail rows. A pattern broad enough to catch filler by accident would
    // catch these too, and the validator would start refusing correct sentences -
    // which looks exactly like a stricter gate until the corpus empties.
    expect(check(entryWith(sentence)).bannedPhrases).toEqual([]);
  });
});
