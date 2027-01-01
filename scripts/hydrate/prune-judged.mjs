// Acts on the judge's refusals instead of holding the entry because of them.
//
// The judge reads each sentence against the pages it cites and returns a verdict
// per sentence, but the only thing the pipeline did with that was set the entry's
// verdict to "fail". One invented relation in forty sentences cost the other
// thirty-nine. On 1 January 2027 the first judged batch came back with 62 of 101
// sentences refused on one entry and 37 entries judged in all; nothing downstream
// could use any of it.
//
// prune-unsupported.mjs already fixed this unit problem for the lexical checks.
// This is the same move for the judge: delete the refused sentence, keep the
// entry, and never rewrite anything.
//
// Three guards, because pruning is also a way to pass a check by erasing the
// body:
//
//   1. The verdict must have been written against the body that is here now.
//      judge-prose.mjs records the hash it read; if the body has changed since,
//      the verdict belongs to text that no longer exists and is not applied.
//   2. If more than one third of the judged sentences are refused, the entry is
//      held whole. A body that wrong needs rewriting, not trimming.
//   3. If pruning would drop the entry's hydration layer, it is held. An entry
//      that can only keep its floors by keeping a falsehood is not publishable
//      either way, and trimming it into a thinner layer hides that.
//
// The entry that survives carries judgedBodyHash: the hash of the body as it now
// stands. The verdict travels bound to the text it actually covers, so a later
// stage cannot read an approval for prose it has never seen.
//
//   node prune-judged.mjs <prose.json> <judged.json> <out.json> \
//        [--report <path>] [--max-share 1/3]
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";

const argv = process.argv.slice(2);
const [IN, JUDGED, OUT] = argv;
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const REPORT = flag("--report");

// The guard is exactly one third, compared as integers. A float comparison
// against 0.33 holds an entry with two refusals in six, and against 0.3334 it
// passes one with 3341 in 10000; neither is the rule, and both are invisible.
const shareFlag = flag("--max-share");
const [MAX_NUM, MAX_DEN] = !shareFlag
  ? [1, 3]
  : shareFlag.includes("/")
    ? shareFlag.split("/").map(Number)
    : [Math.round(Number(shareFlag) * 1e6), 1e6];
const overShare = (refused, total) => refused * MAX_DEN > total * MAX_NUM;

// Resolved from this file, never from the working directory: a caller runs this
// from wherever its data sits, and `new URL(...).pathname` leaves "Apps 2"
// percent-encoded on Windows, which is why fileURLToPath is used throughout.
const here = fileURLToPath(new URL(".", import.meta.url)).replace(/[\\/]$/, "");
const { bodyHash, sentencesOf } = await import(pathToFileURL(`${here}/validate-prose.mjs`).href);
const { gradeHydration } = await import(
  pathToFileURL(fileURLToPath(new URL("../../src/lib/content/hydration-grade.ts", import.meta.url))).href
);

const prose = JSON.parse(readFileSync(IN, "utf8"));
const judged = JSON.parse(readFileSync(JUDGED, "utf8"));

// Which floors the body misses. Compared as a SET DIFFERENCE, not as a layer and
// not as a count. `layer` is not usable here: it counts the image and fact
// floors, which this stage knows nothing about and passes as zero, so every
// entry grades as layer 0 and a guard written against it can never fire - the
// first version of this guard was exactly that, and a mutation round found it
// dead. The difference also makes filtering image and facts out unnecessary:
// they are missing before and after, so they cancel.
const floorsMissing = (entry, body) => gradeHydration({
  slug: entry.slug,
  summary: body,
  references: entry.references ?? [],
  images: 0,
  facts: 0,
}).missing;

// Drops a heading whose section no longer has any prose under it, so a pruned
// entry never ships a bare title.
const dropEmptySections = (lines, note) => {
  const kept = [];
  for (const [i, line] of lines.entries()) {
    if (!line.trim().startsWith("#")) { kept.push(line); continue; }
    const rest = lines.slice(i + 1);
    const next = rest.findIndex((l) => l.trim().startsWith("#"));
    const section = (next === -1 ? rest : rest.slice(0, next)).join("").trim();
    if (section) kept.push(line);
    else note(line.trim());
  }
  return kept;
};

const log = [];
let prunedSentences = 0;
let prunedEntries = 0;
let held = 0;
let stale = 0;
let unjudged = 0;
let unjudgedItems = 0;

for (const entry of prose) {
  if (!entry.body) continue;
  const v = judged[entry.slug];
  if (!v) { unjudged += 1; continue; }

  const readHash = bodyHash(entry.body);
  if (v.bodyHash && v.bodyHash !== readHash) {
    stale += 1;
    log.push({
      slug: entry.slug,
      verdict: "stale verdict, not applied",
      judgedHash: v.bodyHash,
      bodyHash: readHash,
    });
    continue;
  }

  // Silence is not a judgement. judge-parse.mjs asks again for an item the judge
  // did not answer and marks whatever is still unanswered; acting on the rest of
  // the list would delete a sentence on the strength of a reply the parser could
  // not read. Both the entry's verdict and the rows themselves are checked: a
  // "fail" carrying one unanswered row would otherwise pass the string check.
  const all = v.refusedSentences ?? [];
  const silent = v.verdict === "incomplete" || Number(v.unanswered) > 0
    || all.some((r) => r && r.unanswered);
  if (silent) {
    unjudgedItems += 1;
    log.push({
      slug: entry.slug,
      verdict: "incomplete, not applied",
      why: "the judge did not answer for every item",
      unanswered: Number(v.unanswered) || all.filter((r) => r && r.unanswered).length,
    });
    continue;
  }

  const refused = all.filter((r) => r && r.ok === false && r.sentence);

  // A verdict of "fail" whose refusals this script cannot read is not a clean
  // entry, and the empty list must not be read as "nothing to prune". The four
  // b2-judge-*.json files written before Phase 2.4 carry `refusedExamples`,
  // capped at five rows, instead of `refusedSentences`: one of them records
  // "5 of 182 refused" for an entry a second judge refused 53 sentences on.
  // Reading only `refusedSentences` gave an empty list, which fell through to
  // the "nothing to prune" path below and stamped the body as judged with every
  // refused sentence still in it. The capped field is NOT read as a substitute -
  // five of an unknown number is not the list - the entry is held and re-judged.
  if (refused.length === 0 && v.verdict !== "pass") {
    held += 1;
    log.push({
      slug: entry.slug,
      verdict: "held: a failing verdict with no readable refusals",
      why: Array.isArray(v.refusedExamples)
        ? "the verdict carries refusedExamples, the pre-2.4 field, which is capped at five rows; re-judge the entry"
        : `verdict "${v.verdict}" but no refused rows; re-judge the entry`,
    });
    continue;
  }

  entry.judgedBodyHash = readHash;
  entry.judgedBy = v.judgedBy ?? null;
  if (refused.length === 0) continue;

  const total = Number(v.sentences) || sentencesOf(entry.body).length;
  if (total === 0 || overShare(refused.length, total)) {
    held += 1;
    log.push({ slug: entry.slug, verdict: "held for rewrite", refused: refused.length, of: total });
    continue;
  }

  // The refusal names the sentence as the JUDGE was shown it, which is not the
  // text in the body: judge-items.mjs strips the citation markers before asking,
  // so "... in 2004 [1]." is recorded as "... in 2004 .". Matching on that text
  // never succeeded. Measured on 1 January 2027 against hetain-patel - 3
  // refusals, 0 applied, every one logged "refusal did not match the body" -
  // while 49 pins were green, because every fixture wrote its refusal as the raw
  // body text. The script was a no-op on real data.
  //
  // So the comparison is marker-insensitive and made against whole sentences of
  // the body, never a substring: the sentence that is cut is the body's own text.
  const normForMatch = (t) => String(t)
    .replace(/\[[\d,\s]+\]/g, " ")
    .replace(/\s+([.,;:!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  let lines = entry.body.split("\n");
  // Every sentence of the body, with the line it sits on and the exact text to
  // remove. Headings are not sentences to cut.
  const bodySentences = [];
  lines.forEach((line, at) => {
    if (/^#{1,6}\s/.test(line)) return;
    for (const raw of sentencesOf(line)) bodySentences.push({ at, raw, norm: normForMatch(raw) });
  });

  // A refusal that names only part of a sentence is not applied in part. It
  // arises from a verdict file written before 1 January 2027, when the sentence
  // was recorded clipped to 180 characters - and the clip falls mid-word, so
  // deleting the prefix left the tail standing in prose the same run had just
  // stamped as judged.
  const partial = refused.find((r) => {
    const want = normForMatch(r.sentence);
    return !bodySentences.some((b) => b.norm === want)
      && bodySentences.some((b) => b.norm.startsWith(want) && b.norm !== want);
  });
  if (partial) {
    held += 1;
    log.push({
      slug: entry.slug,
      verdict: "held: a refusal did not name a whole sentence",
      why: "the verdict names only part of a sentence in the body, so applying it would leave a fragment",
      sentence: partial.sentence.slice(0, 180),
    });
    continue;
  }

  const removed = [];
  for (const r of refused) {
    const want = normForMatch(r.sentence);
    const hit = bodySentences.find((b) => b.norm === want);
    if (!hit) {
      log.push({ slug: entry.slug, verdict: "refusal did not match the body", sentence: r.sentence.slice(0, 180) });
      continue;
    }
    lines[hit.at] = lines[hit.at].replace(hit.raw, "").replace(/\s{2,}/g, " ").trim();
    removed.push(r);
  }

  // Decided after the cuts, before they are kept: an entry that can only hold its
  // layer by holding the falsehood is held, not trimmed into a thinner one.
  lines = dropEmptySections(lines, (heading) =>
    log.push({ slug: entry.slug, verdict: "empty section removed", sentence: heading }));
  const next = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const was = floorsMissing(entry, entry.body);
  const now = floorsMissing(entry, next);
  const lost = now.filter((f) => !was.includes(f));
  if (lost.length > 0) {
    held += 1;
    log.push({
      slug: entry.slug,
      verdict: "held for rewrite",
      why: `pruning would lose a floor the body already met: ${lost.join(", ")}`,
      refused: refused.length,
      of: total,
    });
    continue;
  }

  for (const r of removed) {
    prunedSentences += 1;
    log.push({ slug: entry.slug, verdict: "removed", why: r.why ?? null, sentence: r.sentence.slice(0, 180) });
  }
  entry.body = next;
  entry.judgedBodyHash = bodyHash(next);
  prunedEntries += 1;
}

writeFileSync(OUT, JSON.stringify(prose));
if (REPORT) writeFileSync(REPORT, JSON.stringify(log, null, 2));
console.log(`${prunedSentences} sentence(s) removed across ${prunedEntries} entr(ies)`);
console.log(`${held} held for rewrite, ${stale} stale verdict(s) ignored, ${unjudgedItems} incomplete, ${unjudged} not judged`);
console.log(`wrote ${OUT}${REPORT ? ` and ${REPORT}` : ""}`);
