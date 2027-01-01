// Control rows for the passage the judge is shown.
//
// Why this exists: the judge was handed `source.slice(0, 2200)` of a 29,314
// character article, so it was asked whether a sentence is supported by the first
// seven per cent of the page. It refused 44 of 101 sentences on one entry with
// reasons like "Ludovico Technique not mentioned" - and the article mentions it,
// along with "free will", "14 years", "feign" and "drug", all past the cut. The
// refusals were an artefact of the window, not a fault in the prose, and acting on
// them would have deleted correct, well-cited sentences.
import { relevantPassages } from "./judge-window.mjs";

// A source long enough to need windowing, with the supporting fact at the very end
// and a decoy near the start that shares no distinctive words with the sentence.
const filler = (word, n) => Array.from({ length: n }, () => word).join(" ");
const LONG = [
  "A Clockwork Orange is a novel by Anthony Burgess, published in 1962.",
  filler("padding", 2000),
  "Alex is conditioned by the Ludovico Technique and loses his capacity for free will.",
].join(" ");

const CASES = [
  ["the supporting passage is at the end of a long source", LONG,
    "Alex is reformed through the Ludovico Technique.", ["Ludovico"]],
  ["a second fact, also past the cut", LONG,
    "The novel explores free will and state control.", ["free will"]],
  ["the lead is kept, because it identifies the subject", LONG,
    "The novel was written by Anthony Burgess.", ["Burgess"]],
];

let fails = 0;
for (const [why, source, sentence, mustContain] of CASES) {
  const shown = relevantPassages(source, sentence);
  for (const needle of mustContain) {
    if (!shown.includes(needle)) { console.log(`FAIL  ${why}: the judge is not shown "${needle}"`); fails++; }
  }
  if (shown.length > 4000) { console.log(`FAIL  ${why}: ${shown.length} characters is more than the budget`); fails++; }
}

// A source where the sentence's words recur throughout. Without a budget, every
// window scores and the judge is handed the whole article again - which is the
// state this function exists to leave. The first version of this control used a
// source whose windows mostly scored zero, so the loop stopped on its own and a
// mutant that ignored the budget survived.
const DENSE = Array.from({ length: 40 },
  (_, i) => `Section ${i}. Alex undergoes the Ludovico Technique and his free will is discussed at length here.`).join(" ");
{
  const shown = relevantPassages(DENSE, "Alex is reformed through the Ludovico Technique and loses his free will.");
  if (shown.length > 4000) {
    console.log(`FAIL  a source that matches throughout must still be cut to the budget, got ${shown.length}`);
    fails++;
  }
  if (!shown.includes("Ludovico")) { console.log("FAIL  a dense source must still show the supporting text"); fails++; }
}

// A source under the budget but longer than one window. Windowing it would drop
// the parts that happen not to match and silently edit a page the judge could
// have read whole. The earlier control used a 54-character source, which is one
// window either way, so a mutant that removed the early return survived.
{
  const MEDIUM = `Abasindi Co-operative was founded in Moss Side in 1980. ${filler("background", 250)} It ran a supplementary school.`;
  if (MEDIUM.length > 3600 || MEDIUM.length < 1200) throw new Error(`fixture must sit between one window and the budget, is ${MEDIUM.length}`);
  if (relevantPassages(MEDIUM, "The co-operative ran a supplementary school.") !== MEDIUM) {
    console.log("FAIL  a source under the budget must be passed through whole, not windowed");
    fails++;
  }
}

// A short source is passed through whole: windowing it would be a silent edit.
const SHORT = "Abasindi Co-operative was founded in Moss Side in 1980.";
if (relevantPassages(SHORT, "The co-operative was founded in 1980.") !== SHORT) {
  console.log("FAIL  a source shorter than the budget must be passed through unchanged");
  fails++;
}

// A sentence with no overlap at all must still get something, or the judge is
// asked to rule on an empty page and will refuse every time.
if (relevantPassages(LONG, "Nothing here matches.").trim().length === 0) {
  console.log("FAIL  a sentence with no overlap must still be shown the source's opening");
  fails++;
}

console.log(`${CASES.length} windowing cases, ${fails} failures`);
process.exit(fails === 0 ? 0 : 1);
