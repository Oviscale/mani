// The hand labels for the judge calibration, and the precision they imply.
//
// Each label was made by reading the sentence against the exact passage the judge
// was shown, via show-calibration.mjs. "true" means the judge was right to refuse;
// "false" means the passage does state the claim and the refusal was wrong;
// "window" means the fact is in the cited article but NOT in the window the judge
// was given, so the refusal is correct on the evidence and the fault is the
// passage selector's.
//
// Recorded as data rather than prose so the precision can be recomputed and
// argued with, and so a later judge version can be scored against the same rows.
import { readFileSync, writeFileSync } from "node:fs";

const LABELS = {
  0:  ["window", "Ludovico Technique is in the cited article but not in the window shown"],
  1:  ["false",  "marker 6 is the Nadsat article, which does state Burgess created it for teenage speech"],
  2:  ["true",   "the source states no themes; 'consequences of unchecked violence' is the writer's gloss"],
  3:  ["false",  "source: droogs 'indulge their taste for ultra-violence' in a 'near-future dystopian city'"],
  4:  ["false",  "source: \"droogs\" in the novel's Anglo-Russian slang"],
  5:  ["true",   "the Igbo article does not mention Irozuru; the 'connects her' clause needs marker 1"],
  6:  ["true",   "the UK Athletics article says nothing about her training"],
  7:  ["false",  "source names 'UK Athletics head long and triple jumps coach John Herbert'"],
  8:  ["true",   "conflates the 2012 National Indoor silver with the Bratislava senior international"],
  9:  ["true",   "the source says she MET the Olympic A qualifying distance; the sentence says she did not qualify"],
  10: ["false",  "source: the fort was sited near the confluence 'in a naturally defensible position'"],
  11: ["false",  "source: the word square 'may be one of the earliest evidences of Christianity in Britain'"],
  12: ["true",   "the source says the vicus grew 'in association with' the fort, not 'outside' it"],
  13: ["true",   "source says 'around the time the Industrial Revolution is considered to have started'; the sentence hardens it to 'marking the start'"],
  14: ["true",   "the source gives no year for Manchester Central; 1880 is not in it"],
  15: ["false",  "source: 'a British actress, model, and media personality'"],
  16: ["true",   "the AS-levels were at Xaverian College, not Whalley Range High School - the relation is inverted"],
  17: ["true",   "the source says she 'went on to graduate'; 'after completing her education' is the writer's framing"],
  18: ["true",   "pure editorial filler; nothing in the source corresponds to it"],
  19: ["true",   "the source says she is 'known for' the role, not that her career began with it"],
  20: ["true",   "'maintaining its academic reputation' appears nowhere in the source"],
  21: ["true",   "the source lists 3 staff; it does not say they oversaw operations or that the building remains central"],
  22: ["true",   "'commitment to providing comprehensive facilities' is editorial"],
  23: ["true",   "INVERTED: the source says foundation status gave the independence and academy status ENDED it"],
  24: ["true",   "the source records the award of Language College status, nothing about additional funding"],
};

const rows = JSON.parse(readFileSync("calibration.json", "utf8"));
for (const [i, [label, note]] of Object.entries(LABELS)) {
  if (!rows[i]) continue;
  rows[i].label = label;
  rows[i].note = note;
}
writeFileSync("calibration.json", JSON.stringify(rows, null, 1));

const labelled = rows.filter((r) => r.label);
const n = (l) => labelled.filter((r) => r.label === l).length;
const judgements = n("true") + n("false"); // the window miss is not a judgement of the prose

console.log(`labelled ${labelled.length} of ${rows.length} refusals\n`);
console.log(`  judge was RIGHT (prose is defective) : ${n("true")}`);
console.log(`  judge was WRONG (source states it)   : ${n("false")}`);
console.log(`  passage selector failed, not the judge: ${n("window")}`);
console.log(`\nprecision on real judgements: ${n("true")}/${judgements} = ${(n("true") / judgements * 100).toFixed(0)}%`);
console.log(`false-refusal rate          : ${n("false")}/${judgements} = ${(n("false") / judgements * 100).toFixed(0)}%`);

// What the true refusals actually are, because the remedy differs per kind.
const EDITORIAL = [2, 18, 20, 22, 17, 19];
const FALSEHOOD = [9, 13, 14, 16, 23, 8];
const CITATION = [5, 6, 12, 21, 24];
console.log(`\nof the ${n("true")} correct refusals:`);
console.log(`  editorial filler the source never states : ${EDITORIAL.length}  (writer defect, cheap to ban)`);
console.log(`  a statement that contradicts the source  : ${FALSEHOOD.length}  (NO lexical gate catches these)`);
console.log(`  a claim the cited page does not carry    : ${CITATION.length}  (citation or scope defect)`);
