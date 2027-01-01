// Removes a sentence the writer said twice.
//
// Measured on 1 January 2027 across the 145 written bodies: 23 of them repeat
// whole sentences verbatim, 211 duplicate occurrences in all, up to 28% of one
// body - bobby-charlton says 43 of its 151 sentences more than once, and
// hetain-patel 32 of 115. Both writers do it, openrouter and mistral alike.
//
// Nothing in the pipeline noticed, and nothing could: the repeated text is true,
// cited and passes every lexical check. The judge sees each occurrence as its own
// claim and answers the same question two or three times, which is also why one
// entry's six refusals were two distinct sentences.
//
// This removes every occurrence after the first, and never rewrites. Two guards,
// the same two prune-judged.mjs uses, because removing text is also a way to pass
// a check by erasing the body:
//
//   1. If more than one third of the sentences are repeats, the entry is held
//      whole. A body that repetitive needs rewriting, not trimming.
//   2. If deduplication would drop a floor the body already met, it is held.
//
//   node dedupe-prose.mjs <prose.json> <out.json> [--report <path>] [--max-share 1/3]
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";

const argv = process.argv.slice(2);
const [IN, OUT] = argv;
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const REPORT = flag("--report");

if (!IN || !OUT) {
  console.error("usage: node dedupe-prose.mjs <prose.json> <out.json> [--report <path>] [--max-share 1/3]");
  process.exit(1);
}

// Integer comparison, as in prune-judged.mjs: a float share of exactly one third
// compares as greater than 1/3 on some counts.
const shareFlag = flag("--max-share");
const [MAX_NUM, MAX_DEN] = !shareFlag ? [1, 3]
  : shareFlag.includes("/") ? shareFlag.split("/").map(Number)
  : [Math.round(Number(shareFlag) * 1e6), 1e6];
const overShare = (repeats, total) => repeats * MAX_DEN > total * MAX_NUM;

const here = path.dirname(fileURLToPath(import.meta.url));
const { sentencesOf } = await import(pathToFileURL(`${here}/validate-prose.mjs`).href);
const { gradeHydration } = await import(pathToFileURL(`${here}/../../src/lib/content/hydration-grade.ts`).href);

// Whitespace is not content: "Town  Hall" and "Town Hall" are the same sentence,
// and a writer that repeats itself often repeats itself with different spacing.
const key = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();

const floorsMissing = (entry, body) => gradeHydration({
  slug: entry.slug, summary: body, references: entry.references ?? [], images: 0, facts: 0,
}).missing;

// A heading with nothing under it before the next heading is removed with it.
const dropEmptySections = (lines, onDrop) => {
  const kept = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!/^#{1,6}\s/.test(line)) { kept.push(line); continue; }
    let hasBody = false;
    for (let j = i + 1; j < lines.length; j++) {
      if (/^#{1,6}\s/.test(lines[j])) break;
      if (lines[j].trim()) { hasBody = true; break; }
    }
    if (hasBody) kept.push(line);
    else onDrop(line);
  }
  return kept;
};

const prose = JSON.parse(readFileSync(IN, "utf8"));
const rows = Array.isArray(prose) ? prose : Object.values(prose);
const log = [];
let changed = 0;
let removedTotal = 0;
let held = 0;

for (const entry of rows) {
  if (!entry?.body) continue;
  const sentences = sentencesOf(entry.body);
  const seen = new Set();
  const repeats = [];
  for (const sentence of sentences) {
    const k = key(sentence);
    if (!k) continue;
    if (seen.has(k)) repeats.push(sentence);
    else seen.add(k);
  }
  if (repeats.length === 0) continue;

  if (overShare(repeats.length, sentences.length)) {
    held += 1;
    log.push({
      slug: entry.slug, verdict: "held for rewrite",
      why: "more than one third of the sentences are repeats",
      repeats: repeats.length, of: sentences.length,
    });
    continue;
  }

  // Walk the body once, keeping the first occurrence of each sentence. The cut is
  // by normalised key, the removal is of the text that is actually there.
  const kept = new Set();
  let lines = entry.body.split("\n");
  const removed = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^#{1,6}\s/.test(lines[i])) continue;
    for (const sentence of sentencesOf(lines[i])) {
      const k = key(sentence);
      if (!k) continue;
      if (!kept.has(k)) { kept.add(k); continue; }
      lines[i] = lines[i].replace(sentence, "").replace(/\s{2,}/g, " ").trim();
      removed.push(sentence);
    }
  }

  lines = dropEmptySections(lines, (heading) =>
    log.push({ slug: entry.slug, verdict: "empty section removed", sentence: heading }));
  const next = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();

  const was = floorsMissing(entry, entry.body);
  const now = floorsMissing(entry, next);
  const lost = now.filter((f) => !was.includes(f));
  if (lost.length > 0) {
    held += 1;
    log.push({
      slug: entry.slug, verdict: "held for rewrite",
      why: `deduplication would lose a floor the body already met: ${lost.join(", ")}`,
      repeats: repeats.length, of: sentences.length,
    });
    continue;
  }

  for (const sentence of removed) {
    removedTotal += 1;
    log.push({ slug: entry.slug, verdict: "removed", sentence: sentence.slice(0, 180) });
  }
  entry.body = next;
  changed += 1;
}

writeFileSync(OUT, JSON.stringify(prose));
if (REPORT) writeFileSync(REPORT, JSON.stringify(log, null, 2));
console.log(`${removedTotal} repeated sentence(s) removed across ${changed} entr(ies), ${held} held`);
console.log(`wrote ${OUT}${REPORT ? ` and ${REPORT}` : ""}`);
