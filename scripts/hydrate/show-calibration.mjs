// Prints each refusal with the region of the passage that bears on the judge's
// stated objection, so a label is made against the evidence the judge actually
// had. An earlier pass at this truncated the passage at 600 characters and I
// mislabelled five rows as "the judge was shown nothing" when the text was simply
// further down the same window.
import { readFileSync } from "node:fs";

const rows = JSON.parse(readFileSync("calibration.json", "utf8"));
const from = Number(process.argv[2] ?? 0);
const to = Number(process.argv[3] ?? rows.length);

const STOP = new Set(["that", "the", "a", "an", "to", "of", "in", "and", "her", "his", "its", "was", "were", "is", "are", "also"]);
const keyWords = (text) => String(text).toLowerCase().match(/[a-z0-9][a-z0-9'-]{2,}/g)?.filter((w) => !STOP.has(w)) ?? [];

for (let i = from; i < Math.min(to, rows.length); i += 1) {
  const r = rows[i];
  const hay = r.passages.join("\n---\n");
  const words = keyWords(r.judgeSaid);
  // The window of the passage where the objection's words are densest.
  let best = 0, bestScore = -1;
  for (let p = 0; p < Math.max(1, hay.length - 400); p += 100) {
    const slice = hay.slice(p, p + 500).toLowerCase();
    const score = words.filter((w) => slice.includes(w)).length;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  console.log(`\n=== #${i}  ${r.slug}  markers ${JSON.stringify(r.markers)}  (${hay.length} chars of source) ===`);
  console.log(`SENTENCE : ${r.sentence}`);
  console.log(`JUDGE SAID NOT STATED: "${r.judgeSaid}"  [objection words found in window: ${bestScore}/${words.length}]`);
  console.log(`SOURCE   : ...${hay.slice(best, best + 500).replace(/\s+/g, " ")}...`);
}
