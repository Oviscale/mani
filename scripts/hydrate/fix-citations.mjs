// Corrects a citation marker to the page the fact actually came from, and nothing
// else.
//
// Measured on the first five bodies written under the corrected prompt: where the
// entry carries a "## Connections" section, nearly every sentence in it fails -
// 9 of 11 on one node, 18 of 22 on another - while the body above it is clean
// (3 of 33, 4 of 21). The cause is one disobeyed instruction: a Connections
// paragraph names the subject and cites only the linked page, which does not
// mention the subject at all. The fact is sourced; the marker is incomplete.
//
// So this does not rewrite prose and never adds a fact. For each failing sentence
// it searches for the SMALLEST set of sources that grounds every hard claim in it,
// starting from the markers the sentence already carries, and rewrites the marker
// to that set. A sentence no set of sources grounds is left exactly as it was, for
// the model repair pass or for removal - a marker is never attached to a claim that
// no fetched page supports.
//
// Two limits are deliberate:
//
//   - at most ONE source is added to the markers a sentence already carries, so
//     support cannot be assembled by sweeping every page in the prompt;
//   - a sentence with no marker and no checkable claim is never given one. "She was
//     convicted of benefit fraud" grounds against any page because it asserts
//     nothing a lexical check can test, and citing it would launder it.
//
//   node fix-citations.mjs <prose.json> <out.json> [--report <path>]
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";

const argv = process.argv.slice(2);
const [IN, OUT] = argv;
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const REPORT = flag("--report");

const here = fileURLToPath(new URL(".", import.meta.url)).replace(/[\\/]$/, "");
const V = await import(pathToFileURL(`${here}/validate-prose.mjs`).href);
const { sentencesOf, groundSentence, markersIn, MARKER } = V;
const { rejoinTrailingMarkers } = await import(
  pathToFileURL(`${here}/marker-position.mjs`).href,
);

const prose = JSON.parse(readFileSync(IN, "utf8"));

/** Is this sentence fully supported by exactly these sources? */
function grounds(sentence, set, sourceTexts) {
  const marked = `${sentence.replace(MARKER, " ")} [${set.join(", ")}]`;
  const g = groundSentence(marked, sourceTexts);
  return g.missing.length === 0 && (g.missingYears ?? []).length === 0 ? g : null;
}

/**
 * The smallest set of sources that grounds the sentence, or null.
 *
 * Order matters: the sentence's own markers are tried first so a correct citation
 * is never rewritten, then one added source, with the subject's own page [1] first
 * because that is where the measured defect puts the fact.
 */
function supportingSet(sentence, own, count, sourceTexts) {
  if (own.length > 0) {
    if (grounds(sentence, own, sourceTexts)) return own;
    const extras = [1, ...Array.from({ length: count }, (_, i) => i + 1)];
    for (const k of extras) {
      if (own.includes(k)) continue;
      const set = [...own, k].sort((a, b) => a - b);
      if (grounds(sentence, set, sourceTexts)) return set;
    }
    return null;
  }
  // No marker at all. A single source must carry the whole sentence, and the
  // sentence must assert something a lexical check can test.
  const probe = groundSentence(`${sentence} [1]`, sourceTexts);
  if (probe.claims === 0) return null;
  for (let k = 1; k <= count; k += 1) if (grounds(sentence, [k], sourceTexts)) return [k];
  return null;
}

const log = [];
let changed = 0;
let unfixable = 0;
let moved = 0;

for (const entry of prose) {
  if (!entry.body) continue;
  // A marker written on the far side of the full stop belongs to the sentence
  // BEFORE it. Move it back before anything reads a sentence, or every check
  // below runs against a sentence whose own marker has been split off.
  const rejoined = rejoinTrailingMarkers(entry.body);
  if (rejoined.moved > 0) {
    entry.body = rejoined.body;
    moved += rejoined.moved;
    log.push({ slug: entry.slug, verdict: "marker moved back before the stop", count: rejoined.moved });
  }
  const texts = entry.sourceText ?? [];
  const count = texts.length;
  const lines = entry.body.split("\n");
  const rewritten = lines.map((line) => {
    const trimmed = line.trim();
    // A heading carries no marker by design and is grounded against every source.
    if (!trimmed || trimmed.startsWith("#") || /^\*\*[^*]+\*\*$/.test(trimmed)) return line;
    let out = line;
    for (const sentence of sentencesOf(line)) {
      const own = markersIn(sentence);
      const g = groundSentence(sentence, texts);
      if (g.missing.length === 0 && (g.missingYears ?? []).length === 0 && own.length > 0) continue;
      const set = supportingSet(sentence, own, count, texts);
      if (!set || (own.length === set.length && own.every((v, i) => v === set[i]))) {
        unfixable += 1;
        log.push({ slug: entry.slug, verdict: "left alone", sentence: sentence.slice(0, 180), missing: g.missing.slice(0, 5), markers: own });
        continue;
      }
      const marker = `[${set.join(", ")}]`;
      const stripped = sentence.replace(MARKER, "").replace(/\s+([.!?])\s*$/, "$1").trim();
      const end = /[.!?]$/.test(stripped) ? stripped.slice(0, -1) : stripped;
      const stop = /[.!?]$/.test(stripped) ? stripped.slice(-1) : ".";
      const fixed = `${end.trim()} ${marker}${stop}`;
      if (out.includes(sentence)) {
        out = out.replace(sentence, fixed);
        changed += 1;
        log.push({ slug: entry.slug, verdict: "marker corrected", from: own, to: set, sentence: sentence.slice(0, 180) });
      }
    }
    return out;
  });
  entry.body = rewritten.join("\n");
}

writeFileSync(OUT, JSON.stringify(prose));
if (REPORT) writeFileSync(REPORT, JSON.stringify(log, null, 2));
console.log(`${moved} marker(s) moved back before the stop, ${changed} marker(s) corrected, ${unfixable} sentence(s) no fetched page supports`);
console.log(`wrote ${OUT}${REPORT ? ` and ${REPORT}` : ""}`);
