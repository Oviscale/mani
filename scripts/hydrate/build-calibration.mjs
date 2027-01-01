// Builds the judge calibration set: every refusal the judge has recorded, paired
// with the EXACT passage it was shown, so each can be labelled true refusal or
// false refusal by reading.
//
// Why this exists. Three reviewers independently said the same thing on 1 January
// 2027: nothing may be deleted on the strength of a verdict whose false-positive
// rate has never been measured. The judge demonstrably catches real falsehoods -
// it caught "the screenplay and production were overseen by Burgess", which no
// cited page states - and it demonstrably refuses true sentences too, including
// "A Clockwork Orange is a dystopian novel by Anthony Burgess". Until the split
// between those two is a number, a refusal is not evidence of anything.
//
//   node build-calibration.mjs <prose.json> <out.json> [verdict files...]
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { relevantPassages } from "./judge-window.mjs";

const argv = process.argv.slice(2);
const flagAt = argv.indexOf("--per-entry");
const PER_ENTRY = flagAt >= 0 ? Number(argv[flagAt + 1]) : 5;
const [PROSE, OUT, ...given] = argv.filter((a, i) => i !== flagAt && i !== flagAt + 1);
const prose = new Map(JSON.parse(readFileSync(PROSE, "utf8")).map((e) => [e.slug, e]));

const files = given.length ? given : readdirSync(".").filter((f) => /^b2-judge-\d+\.json$/.test(f));

const rows = [];
for (const file of files) {
  let verdicts;
  try { verdicts = JSON.parse(readFileSync(file, "utf8")); } catch { continue; }
  for (const v of Object.values(verdicts)) {
    const entry = prose.get(v.slug);
    if (!entry) continue;
    // Up to --per-entry refusals, default 5. The cap exists so one entry with 62
    // refusals does not become the whole calibration set; raise it to label more
    // from fewer entries. `refusedExamples` is the pre-2.4 field name, kept so the
    // four verdict files written before the rename still build.
    for (const r of (v.refusedSentences ?? v.refusedExamples ?? []).slice(0, PER_ENTRY)) {
      // An item the judge never answered is not a judgement and must not be
      // labelled as one: it would score as a refusal the judge never made.
      if (r.unanswered) continue;
      // The judge saw the windowed passage, not the whole article. Show exactly
      // that, or the label is made against evidence the judge never had.
      const shown = (r.markers ?? [])
        .map((i) => relevantPassages(entry.sourceText?.[i - 1] ?? "", r.sentence))
        .filter(Boolean);
      rows.push({
        slug: v.slug,
        judgedBy: v.judgedBy ?? null,
        writtenBy: v.writtenBy ?? null,
        sentence: r.sentence,
        markers: r.markers ?? [],
        judgeSaid: r.why ?? "",
        passages: shown,
        label: null,        // "true" = the judge was right, "false" = it was wrong
        note: null,
      });
    }
  }
}

writeFileSync(OUT, JSON.stringify(rows, null, 1));
console.log(`${rows.length} refusals from ${files.length} verdict file(s) -> ${OUT}`);
const noSource = rows.filter((r) => r.passages.length === 0).length;
console.log(`${noSource} carry no passage at all (the judge was shown nothing; those are gate faults, not judgements)`);
const byJudge = {};
for (const r of rows) byJudge[r.judgedBy ?? "unknown"] = (byJudge[r.judgedBy ?? "unknown"] ?? 0) + 1;
console.log("by judge:", JSON.stringify(byJudge));
