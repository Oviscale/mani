// Moves a citation marker written AFTER a sentence terminator back in front of
// it, so the sentence it supports is the sentence that carries it.
//
// sentencesOf splits on /(?<=[.!?])(\s+)/. A body that reads
//   "... handed over the institution's Royal Charter . [1] A multistorey tower"
// is therefore TWO sentences: the first carries no marker at all, and the second
// is credited with a source for a claim it does not make. Every downstream check
// then fires on the first one - uncited, ungrounded, and inventing the years it
// states - while the prose itself is sourced and correct.
//
// Measured on 1 January 2027 over the 208 bodies in b2-pruned-or22.json: 703
// occurrences across 29 entries. The seven entries blocked from publication
// after the judge pass carried 60 to 122 each; in university-of-salford all five
// reported faults were this one shape.
//
// Two things are deliberately NOT done. A marker that opens a line is the
// writer's own paragraph marker and is left where it is, because pulling it onto
// the line above moves text between paragraphs. And a full stop that belongs to
// an abbreviation is not a terminator, so the list below is excluded - "Ferranti
// Ltd. [1]" would otherwise become "Ferranti Ltd [1]." and invent a sentence
// break. Measured on the same corpus: one occurrence in 703.

export const ABBREVIATIONS = [
  "Ltd", "Ltd", "Inc", "Co", "Corp", "Plc", "plc",
  "Mr", "Mrs", "Ms", "Dr", "Prof", "Rev", "Hon", "Sir",
  "Jr", "Sr", "St", "No", "Vol", "Ave", "Rd",
  "vs", "etc", "eg", "ie", "approx",
];

const ABBREV = new Set(ABBREVIATIONS);

// One marker, or a run of them: [1], [1, 2], [1] [7].
const RUN = "\\[\\d+(?:\\s*,\\s*\\d+)*\\](?:[^\\S\\r\\n]*\\[\\d+(?:\\s*,\\s*\\d+)*\\])*";
// The word immediately before the stop is captured so an abbreviation can be
// recognised, and so the space the move needs is put back. [^\S\r\n] is "whitespace but not a line break".
const TRAILING = new RegExp(`([^\\s.!?]*)[^\\S\\r\\n]*([.!?])[^\\S\\r\\n]*(${RUN})`, "g");

export function rejoinTrailingMarkers(body) {
  const text = String(body ?? "");
  let moved = 0;
  const out = text.replace(TRAILING, (whole, word, stop, markers) => {
    if (ABBREV.has(word)) return whole;
    moved += 1;
    const tidy = markers.replace(/\]\s*\[/g, "] [").replace(/\s{2,}/g, " ");
    return `${word ? `${word} ` : ""}${tidy}${stop}`;
  });
  return { body: out, moved };
}
