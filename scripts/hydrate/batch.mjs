// One batch, start to a list of entries fit to publish.
//
// Takes whatever the three writers have finished so far, and runs the fixed
// sequence over it:
//
//   1. merge the workers' files, newest body wins, duplicates by slug dropped
//   2. correct citation markers deterministically (fix-citations)
//   3. delete the sentences no fetched page supports (prune-unsupported)
//   4. remove a sentence the writer said twice (dedupe-prose), then validate
//   5. rewrite what STILL fails, telling the model exactly what (repair-prose)
//   6. correct and prune the rewrite, because it can reintroduce the same slips
//   7. validate again, and list what clears
//   8. with --judged <file>, delete the sentences the judge refused
//      (prune-judged) and validate once more
//
// Step 5 is the only one that calls a model, and after steps 2 and 3 it is needed
// for a minority of entries: on the first 34 bodies the deterministic steps alone
// took the number fit to publish from 1 to 20. Neither of them ever adds a fact -
// one moves a marker onto the page that demonstrably carries the claim, the other
// deletes a sentence outright rather than rewriting it.
//
// Step 8 is off unless a judged file is named. The judge itself is a separate
// command (judge-prose.mjs) because it calls a model; batch.mjs only acts on a
// verdict that already exists, and prune-judged refuses a verdict whose body hash
// does not match the body it is handed.
//
//   doppler run ... -- node batch.mjs <batch-name> [--no-repair] [--limit N]
//                                     [--judged <judged.json>]
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
const NAME = argv[0] ?? "batch";
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const NO_REPAIR = argv.includes("--no-repair");
const LIMIT = flag("--limit");

const here = fileURLToPath(new URL(".", import.meta.url)).replace(/[\\/]$/, "");
const at = (f) => path.join(here, f);
const run = (file, args) => execFileSync(process.execPath, [at(file), ...args], { encoding: "utf8", cwd: process.cwd(), stdio: ["ignore", "pipe", "inherit"] });

// ---- 1. merge ----
const WORKERS = ["prose-v3.json", "prose-w0.json", "prose-w1.json", "prose-w2.json"];
const bySlug = new Map();
for (const w of WORKERS) {
  if (!existsSync(at(w))) continue;
  for (const r of JSON.parse(readFileSync(at(w), "utf8"))) {
    // A record with a body always beats one that only records a skip, whichever
    // file it came from: the workers hold disjoint slices, but the seed file and a
    // worker can both hold a slug.
    const held = bySlug.get(r.slug);
    if (!held || (!held.body && r.body)) bySlug.set(r.slug, r);
  }
}
const merged = [...bySlug.values()];
const written = merged.filter((r) => r.body);
writeFileSync(at(`${NAME}-merged.json`), JSON.stringify(merged));
console.log(`merged ${merged.length} records, ${written.length} with a body`);

// ---- 2. correct the markers ----
console.log(run("fix-citations.mjs", [at(`${NAME}-merged.json`), at(`${NAME}-marked.json`), "--report", at(`${NAME}-citation-fixes.json`)]).trim());

// ---- 3. delete what no page supports ----
console.log(run("prune-unsupported.mjs", [at(`${NAME}-marked.json`), at(`${NAME}-fixed.json`), "--report", at(`${NAME}-pruned.json`)]).trim());
// Before validation and before the judge: 23 of 145 written bodies repeated whole
// sentences verbatim, and the judge is charged once per occurrence, so one entry's
// six refusals were two distinct sentences asked three and four times over.
console.log(run("dedupe-prose.mjs", [at(`${NAME}-fixed.json`), at(`${NAME}-fixed.json`), "--report", at(`${NAME}-deduped.json`)]).trim());

// ---- 4. validate ----
console.log(run("validate-prose.mjs", [at(`${NAME}-fixed.json`), at(`${NAME}-report.json`)]).trim());

const clears = (r) => r.layerIgnoringImages === 1 && r.ungrounded === 0 && r.inventedYears === 0
  && r.uncitedSentences === 0 && r.bannedPhrases.length === 0 && r.markersOutOfRange === 0;

let report = JSON.parse(readFileSync(at(`${NAME}-report.json`), "utf8"));
console.log(`after the deterministic passes: ${report.filter(clears).length} of ${report.length} clear every lexical check`);

if (!NO_REPAIR && report.some((r) => !clears(r))) {
  // ---- 5. rewrite what is left ----
  console.log(run("repair-prose.mjs", [at(`${NAME}-fixed.json`), at(`${NAME}-report.json`), at("sources.json"), at("expanded.json"), ...(LIMIT ? ["--limit", LIMIT] : [])]).trim());
  // ---- 6. and correct and prune the rewrite ----
  console.log(run("fix-citations.mjs", [at(`${NAME}-fixed.json`), at(`${NAME}-marked.json`), "--report", at(`${NAME}-citation-fixes-2.json`)]).trim());
  console.log(run("prune-unsupported.mjs", [at(`${NAME}-marked.json`), at(`${NAME}-fixed.json`), "--report", at(`${NAME}-pruned-2.json`)]).trim());
  // ---- 7. validate again ----
  console.log(run("validate-prose.mjs", [at(`${NAME}-fixed.json`), at(`${NAME}-report.json`)]).trim());
  report = JSON.parse(readFileSync(at(`${NAME}-report.json`), "utf8"));
}

// ---- 8. act on the judge's refusals ----
const JUDGED = flag("--judged");
if (JUDGED) {
  console.log(run("prune-judged.mjs", [at(`${NAME}-fixed.json`), JUDGED, at(`${NAME}-fixed.json`), "--report", at(`${NAME}-judge-pruned.json`)]).trim());
  console.log(run("validate-prose.mjs", [at(`${NAME}-fixed.json`), at(`${NAME}-report.json`)]).trim());
  report = JSON.parse(readFileSync(at(`${NAME}-report.json`), "utf8"));
  console.log(`after the judge's refusals: ${report.filter(clears).length} of ${report.length} clear every lexical check`);
}

const ready = report.filter(clears).map((r) => r.slug);
writeFileSync(at(`${NAME}-ready.json`), JSON.stringify(ready, null, 2));
console.log(`\n${ready.length} entries fit to publish; slugs in ${at(`${NAME}-ready.json`)}`);
for (const r of report.filter((x) => !clears(x))) {
  const why = [
    r.layerIgnoringImages === 0 ? `below the floors (${r.missing.filter((m) => m !== "image" && m !== "facts").join(", ")})` : null,
    r.ungrounded ? `${r.ungrounded} ungrounded` : null,
    r.inventedYears ? `${r.inventedYears} bad year` : null,
    r.uncitedSentences ? `${r.uncitedSentences} uncited` : null,
    r.bannedPhrases.length ? "banned phrasing" : null,
    r.markersOutOfRange ? "marker out of range" : null,
  ].filter(Boolean);
  console.log(`  HELD  ${r.slug.padEnd(30)} ${why.join("; ")}`);
}
