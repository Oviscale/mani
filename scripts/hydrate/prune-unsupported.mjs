// Removes the sentences no fetched page supports, instead of holding the whole
// entry because of them.
//
// Measured on the first 34 bodies, after the deterministic marker correction had
// already run: median 21 distinct cited sources and 1,512 words, every structural
// target met - and 1 entry of 34 fit to publish, because 31 still carried at least
// one sentence the grounding check refuses. An entry of forty sentences and two
// hundred proper nouns is rejected whole by one odd name. That is the wrong unit:
// the defect is the sentence.
//
// So each failing sentence is deleted, and the entry keeps the rest. Nothing is
// rewritten and nothing is invented. A sentence is deleted when, after its marker
// has already been corrected to whatever page does support it:
//
//   - it names something that appears in none of the pages it cites, or
//   - it gives a year that appears in none of them, or
//   - it carries no marker at all.
//
// Two guards keep this from becoming a way of passing the check by erasing the
// entry. If deleting would take more than a third of the sentences, the entry is
// left whole and held for the model repair instead - a body that wrong needs
// rewriting, not trimming. And a paragraph reduced to nothing is removed with its
// heading, so the entry never ships an empty section.
//
//   node prune-unsupported.mjs <prose.json> <out.json> [--report <path>] [--max-share 0.33]
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";

const argv = process.argv.slice(2);
const [IN, OUT] = argv;
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const REPORT = flag("--report");
const MAX_SHARE = Number(flag("--max-share") ?? 0.33);

const here = fileURLToPath(new URL(".", import.meta.url)).replace(/[\\/]$/, "");
const V = await import(pathToFileURL(`${here}/validate-prose.mjs`).href);
const { sentencesOf, groundSentence, markersIn, clausesOf, BANNED } = V;

const prose = JSON.parse(readFileSync(IN, "utf8"));

const unsupported = (sentence, texts) => {
  const g = groundSentence(sentence, texts);
  // Banned phrasing is checked FIRST and against the sentence, because
  // validate-prose.mjs tests each pattern against the whole BODY and reports one
  // refusal for the entry. That made a per-sentence defect look like a per-entry
  // one, and nothing removed the sentence. Measured 1 January 2027 on the 24-body
  // web batch after both prunes: 5 entries held, each on exactly one banned
  // phrase, in otherwise publishable prose of 500 to 1,100 words.
  const banned = BANNED.find((re) => re.test(sentence));
  if (banned) return `banned phrasing: ${banned}`;
  if (markersIn(sentence).length === 0) return "no citation";
  if (g.missing.length > 0) return `not in the cited pages: ${g.missing.slice(0, 3).join(", ")}`;
  if ((g.missingYears ?? []).length > 0) return `year not in the cited pages: ${g.missingYears.join(", ")}`;
  // A semicolon joins two claims and only one may carry the marker.
  if (clausesOf(sentence).length > 0) return "an uncited clause";
  return null;
};

const log = [];
let pruned = 0;
let held = 0;

for (const entry of prose) {
  if (!entry.body) continue;
  const texts = entry.sourceText ?? [];
  const lines = entry.body.split("\n");

  // Decide first, cut second: the share is measured over the whole entry, so a
  // body that is mostly unsupported is never quietly trimmed into shape.
  // The entry is prose; the reference list is rendered by the page from the
  // reference data, not written by the model. Several bodies ended with a bare
  // numbered list - "[11] National Union of Women's Suffrage Societies - Wikipedia"
  // - which the checker read as sentences and reported for the name "Wikipedia".
  // A line that is a marker followed by a title and nothing else is that list.
  for (const [i, line] of lines.entries()) {
    if (/^\s*\[\d+\]\s+\S/.test(line) && !/[.!?]\s*$/.test(line.trim())) {
      lines[i] = "";
      log.push({ slug: entry.slug, verdict: "reference line removed", sentence: line.trim().slice(0, 140) });
    }
  }

  const verdicts = [];
  for (const [i, line] of lines.entries()) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || /^\*\*[^*]+\*\*$/.test(trimmed)) continue;
    for (const s of sentencesOf(line)) {
      const why = unsupported(s, texts);
      if (why) verdicts.push({ line: i, sentence: s, why });
    }
  }
  const total = lines.flatMap((l) => (l.trim().startsWith("#") ? [] : sentencesOf(l))).length;
  if (verdicts.length === 0) continue;
  if (total === 0 || verdicts.length / total > MAX_SHARE) {
    held += 1;
    log.push({ slug: entry.slug, verdict: "held for rewrite", unsupported: verdicts.length, of: total });
    continue;
  }

  const out = [...lines];
  for (const v of verdicts) {
    if (!out[v.line]?.includes(v.sentence)) continue;
    out[v.line] = out[v.line].replace(v.sentence, "").replace(/\s{2,}/g, " ").trim();
    pruned += 1;
    log.push({ slug: entry.slug, verdict: "removed", why: v.why, sentence: v.sentence.slice(0, 180) });
  }

  // A heading whose section is now empty would ship as a bare title.
  const kept = [];
  for (const [i, line] of out.entries()) {
    const isHeading = line.trim().startsWith("#");
    if (!isHeading) { kept.push(line); continue; }
    const rest = out.slice(i + 1);
    const nextHeading = rest.findIndex((l) => l.trim().startsWith("#"));
    const section = (nextHeading === -1 ? rest : rest.slice(0, nextHeading)).join("").trim();
    if (section) kept.push(line);
    else log.push({ slug: entry.slug, verdict: "empty section removed", sentence: line.trim() });
  }
  entry.body = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

writeFileSync(OUT, JSON.stringify(prose));
if (REPORT) writeFileSync(REPORT, JSON.stringify(log, null, 2));
console.log(`${pruned} sentence(s) removed, ${held} entr(ies) held for rewrite (over ${Math.round(MAX_SHARE * 100)}% unsupported)`);
console.log(`wrote ${OUT}${REPORT ? ` and ${REPORT}` : ""}`);
