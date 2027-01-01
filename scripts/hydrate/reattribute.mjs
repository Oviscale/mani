// Moves a refused sentence's citation marker to the page that actually states
// the claim.
//
// A judge refusal usually means the marker names the wrong page, not that the
// claim is unsupported. Measured on 1 January 2027 over the 397 refusals gemini
// recorded across the first nine entries of the 64-entry run: every one of the
// 397 claims is stated somewhere in that entry's own fetched sources, and none
// is absent from all of them. Narrowing to castlefield and abigail-irozuru and
// searching for the smallest grounding set, 66 of 73 refused sentences are
// grounded by a single source and the other 7 by two.
//
// fix-citations.mjs cannot repair these. It only acts on sentences its own
// lexical check already calls ungrounded, and these pass that check against the
// page they name - the proper nouns and years happen to appear there - while
// the page does not state the claim. The judge knows something the lexical
// check does not, so the judge's refusals drive this step.
//
// Three limits keep it from laundering a claim:
//
//   - the repaired set is never the set the judge just refused, so the entry
//     cannot go back carrying the same citation and the loop terminates; a page
//     that was refused may still join a LARGER set, because it often states
//     part of a claim that spans two pages. Excluding it outright stranded 201
//     of 514 refusals, of which 194 are grounded by a different pair that
//     includes it and only 7 by nothing at all;
//   - a page the judge has not refused is preferred, and the refused one is
//     brought back only when nothing else grounds the claim on its own;
//   - at most MAX_SET pages, so support cannot be assembled by sweeping the
//     whole prompt;
//   - a sentence no set grounds is left exactly as it was and counted
//     unresolved. Nothing is rewritten and no fact is invented.
//
// The repair is not trusted on its own: the entry goes back to the judge
// afterwards, and a marker that is still wrong is refused again.

export const MAX_SET = 2;

// The verdict records a claim with its markers stripped, which leaves a space
// before the full stop. Comparison ignores markers and that spacing.
const norm = (t) => String(t)
  .replace(/\[[\d,\s]+\]/g, " ")
  .replace(/\s+([.,;:!?])/g, "$1")
  .replace(/\s+/g, " ")
  .trim()
  .toLowerCase();

const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// Every candidate set up to `cap` pages, smallest first, and within a size the
// sets that avoid the refused pages before those that use one. The set the
// judge refused is never offered back.
const sets = (n, refused, cap) => {
  const pool = [];
  for (let i = 1; i <= n; i += 1) pool.push(i);
  const out = [];
  for (let k = 1; k <= cap; k += 1) {
    if (k > pool.length) break;
    const tier = [];
    const idx = Array.from({ length: k }, (_, i) => i);
    for (;;) {
      const set = idx.map((i) => pool[i]);
      if (!same(set, refused)) tier.push(set);
      let p = k - 1;
      while (p >= 0 && idx[p] === pool.length - k + p) p -= 1;
      if (p < 0) break;
      idx[p] += 1;
      for (let q = p + 1; q < k; q += 1) idx[q] = idx[q - 1] + 1;
    }
    const clean = tier.filter((set) => set.every((i) => !refused.includes(i)));
    const reuse = tier.filter((set) => set.some((i) => refused.includes(i)));
    out.push(...clean, ...reuse);
  }
  return out;
};

export function reattribute(entry, refused, deps) {
  const { sentencesOf, markersIn, groundSentence } = deps;
  const texts = entry.sourceText ?? [];
  const log = [];
  let changed = 0;
  let unresolved = 0;
  let lines = String(entry.body ?? "").split("\n");

  const grounds = (claim, set) => {
    const g = groundSentence(`${claim} [${set.join(", ")}]`, texts);
    return g.missing.length === 0 && (g.missingYears ?? []).length === 0;
  };

  for (const r of refused ?? []) {
    const want = norm(r.sentence);
    if (!want) continue;
    let at = -1;
    let raw = null;
    lines.forEach((line, i) => {
      if (raw !== null || /^#{1,6}\s/.test(line)) return;
      for (const s of sentencesOf(line)) {
        if (norm(s) === want) { at = i; raw = s; return; }
      }
    });
    if (raw === null) continue;

    const own = markersIn(raw);
    const claim = raw.replace(/\[[\d,\s]+\]/g, " ").replace(/\s+([.,;:!?])/g, "$1").replace(/\s{2,}/g, " ").trim();
    const found = sets(texts.length, own, MAX_SET).find((set) => grounds(claim, set));
    if (!found) { unresolved += 1; continue; }

    const fixed = `${claim.replace(/([.!?])\s*$/, "")} [${found.join(", ")}]${(claim.match(/([.!?])\s*$/) ?? [, "."])[1]}`;
    lines[at] = lines[at].replace(raw, fixed);
    changed += 1;
    log.push({ from: own, to: found, sentence: claim.slice(0, 180) });
  }

  return { body: lines.join("\n"), changed, unresolved, log };
}

// node reattribute.mjs <prose.json> <judge.json> <out.json> [--report <path>]
if (import.meta.url === (await import("node:url")).pathToFileURL(process.argv[1] ?? "").href) {
  const { readFileSync, writeFileSync } = await import("node:fs");
  const { pathToFileURL, fileURLToPath } = await import("node:url");
  const argv = process.argv.slice(2);
  const [IN, JUDGE, OUT] = argv;
  const at = argv.indexOf("--report");
  const REPORT = at >= 0 ? argv[at + 1] : null;
  const here = fileURLToPath(new URL(".", import.meta.url)).replace(/[\\/]$/, "");
  const V = await import(pathToFileURL(`${here}/validate-prose.mjs`).href);
  const deps = { sentencesOf: V.sentencesOf, markersIn: V.markersIn, groundSentence: V.groundSentence };

  const prose = JSON.parse(readFileSync(IN, "utf8"));
  const verdicts = JSON.parse(readFileSync(JUDGE, "utf8"));
  const report = [];
  let moved = 0;
  let left = 0;
  let touched = 0;
  for (const entry of prose) {
    const v = verdicts[entry.slug];
    if (!entry.body || !v || v.verdict === "pass") continue;
    // A verdict written against different text says nothing about this body.
    if (v.bodyHash && v.bodyHash !== V.bodyHash(entry.body)) {
      report.push({ slug: entry.slug, verdict: "stale verdict ignored" });
      continue;
    }
    const rows = Array.isArray(v.refusedSentences) ? v.refusedSentences : [];
    if (rows.length === 0) continue;
    const out = reattribute(entry, rows, deps);
    if (out.changed > 0) { entry.body = out.body; touched += 1; }
    moved += out.changed;
    left += out.unresolved;
    report.push({ slug: entry.slug, moved: out.changed, unresolved: out.unresolved, log: out.log });
  }
  writeFileSync(OUT, JSON.stringify(prose));
  if (REPORT) writeFileSync(REPORT, JSON.stringify(report, null, 1));
  console.log(`${moved} marker(s) re-attributed across ${touched} entr(ies), ${left} refusal(s) no page grounds`);
  console.log(`wrote ${OUT}${REPORT ? ` and ${REPORT}` : ""}`);
}
