// A second model, of a different family from the writer, reads each sentence
// beside the text of the source that sentence itself cites, and says whether that
// source supports it.
//
// This exists because two defects are not reachable by any lexical check, and both
// were demonstrated on real output on 30 December 2026:
//
//   - an invented RELATION between real tokens. "She won gold at the Olympics in
//     2012 and was banned for doping in 2016 [1]" uses only words that are on the
//     page; every name and figure matches; the claim is false.
//   - a sentence that asserts something the page does not mention at all while
//     carrying a correct marker and no checkable token.
//
// The judge is itself a model and will pass things it should not. That is why its
// verdict, the provider and the model go into the report and then into the ledger:
// a wrong call becomes traceable rather than anonymous.
//
// Prompts are deliberately short - one question, a handful of items - because long
// prompts make small free-tier models loop or answer about the wrong item.
//
//   doppler run --project oviscale-platform --config dev -- \
//     node judge-prose.mjs <prose.json> <report.json> <out.json> [--limit N] [--only slug]
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { relevantPassages } from "./judge-window.mjs";
import { batchesFor, layoutFor } from "./judge-batching.mjs";

const here = fileURLToPath(new URL(".", import.meta.url)).replace(/[\\/]$/, "");
const { sentencesOf, bodyHash, markersIn, stripMarkers } = await import(pathToFileURL(`${here}/validate-prose.mjs`).href);

const argv = process.argv.slice(2);
const [PROSE, REPORT, OUT] = argv;
const flag = (n, d = null) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const LIMIT = Number(flag("--limit") ?? 0) || Infinity;
const ONLY = (flag("--only") ?? "").split(",").filter(Boolean);
// A different family from the writer. The writer rotates groq, mistral and
// openrouter; a reviewer that is the tool that produced the work is not a reviewer,
// so each entry is judged by a provider it was NOT written by.
const PROVIDERS = (flag("--providers") ?? "groq,mistral,openrouter").split(",").filter(Boolean);
const PER_CALL = Number(flag("--per-call") ?? 6);
const CALL = "C:/Users/eetad/Apps 2/Operations/harness/sandbox-llm-gate/scripts/call.mjs";
const TMP = path.join(here, "judge");
mkdirSync(TMP, { recursive: true });

const prose = JSON.parse(readFileSync(PROSE, "utf8"));
const reports = new Map(JSON.parse(readFileSync(REPORT, "utf8")).map((r) => [r.slug, r]));
const cooldown = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ask(promptText, tag, avoid) {
  const promptFile = path.join(TMP, `${tag}.txt`);
  const outFile = path.join(TMP, `${tag}.out.txt`);
  writeFileSync(promptFile, promptText, "utf8");
  const usable = PROVIDERS.filter((p) => p !== avoid);
  let lastError = "no provider tried";
  for (let round = 0; round < 3; round += 1) {
    for (const provider of usable) {
      if (Date.now() < (cooldown.get(provider) ?? 0)) continue;
      try {
        execFileSync(process.execPath, [CALL, "--provider", provider, "--expect", "1200", "--prompt-file", promptFile, "--output", outFile], {
          stdio: ["ignore", "pipe", "pipe"], timeout: 150_000,
        });
        const text = readFileSync(outFile, "utf8").trim();
        if (text.length > 4) return { text, provider };
        lastError = `${provider}: empty answer`;
      } catch (error) {
        const detail = `${error.stdout ?? ""}${error.stderr ?? ""}`;
        lastError = `${provider}: ${detail.slice(-140).replace(/\s+/g, " ")}`;
        if (/429/.test(detail)) cooldown.set(provider, Date.now() + 65_000);
      }
    }
    const next = Math.min(...usable.map((p) => cooldown.get(p) ?? 0));
    if (round < 2) await sleep(Math.min(Math.max(2000, next - Date.now()), 70_000));
  }
  throw new Error(lastError);
}

/** One short question. The model sees only what it needs to answer it. */
const PROMPT = (items) => {
  // Identical sources are written ONCE under a label and each claim names the
  // label it cites. The claims in a call are unchanged and so is the set of
  // sources visible in it; only the repetition is gone. See judge-batching.mjs.
  const { sources, claims } = layoutFor(items);
  return `For each numbered claim, decide whether the source text it names states that claim.

Answer with one line per number and nothing else:
  <number>: YES
  <number>: NO - <the part the source does not state, in under 12 words>

Say NO if the source does not mention it, if the source says something different,
or if the claim joins two things the source does not join. Do not use any knowledge
of your own. Judge each claim only against the source it names.

${sources.map((s) => `=== SOURCE ${s.label} ===\n${s.source}`).join("\n\n")}

${claims.map((c, i) => `--- ${i + 1} (source ${c.label}) ---\nCLAIM: ${c.sentence}`).join("\n\n")}
`;
};

const results = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : {};

const candidates = prose
  .filter((p) => p.body && reports.has(p.slug))
  .filter((p) => ONLY.length === 0 || ONLY.includes(p.slug))
  .filter((p) => !results[p.slug])
  .slice(0, LIMIT);

console.log(`${candidates.length} entries to judge (${Object.keys(results).length} already judged)`);

for (const [index, entry] of candidates.entries()) {
  const sentences = sentencesOf(entry.body);
  const items = [];
  for (const sentence of sentences) {
    const markers = markersIn(sentence);
    if (markers.length === 0) continue; // the lexical check already refuses these
    // Only the pages this sentence cites, trimmed, because a judge given every
    // source is answering a different and easier question.
    // NOT slice(0, 2200). That showed the judge the first seven per cent of a
    // 29k-character article and it refused 44 of 101 sentences on one entry for
    // facts the article states further down. relevantPassages picks the windows
    // that actually bear on this sentence. See judge-window.mjs.
    const source = markers
      .map((i) => relevantPassages(entry.sourceText?.[i - 1] ?? "", sentence))
      .filter(Boolean).join("\n---\n");
    if (!source) continue;
    items.push({ sentence: stripMarkers(sentence).replace(/\s{2,}/g, " ").trim(), source, markers });
  }

  const verdicts = [];
  let judgedBy = null;
  try {
    // 49.1% of the source bytes in these prompts were the SAME passage pasted once
    // per claim, which is what pushed them to 24 KB, truncated openrouter
    // (finish_reason length) and drove groq to 429. Claims are therefore grouped by
    // the source they cite, so the passage is sent once. Grouping is BY IDENTICAL
    // SOURCE, never across sources: a claim must never be shown a page it did not
    // cite, or the judge is answering the easier question.
    for (const [b, batch] of batchesFor(items, PER_CALL).entries()) {
      const { text, provider } = await ask(PROMPT(batch), `${entry.slug}-${b}`, entry.provider?.split(" ")[0]);
      judgedBy = provider;
      // [ \t-]*, NOT [\s-]*. \s includes the newline, so after "1: YES" the class
      // ate the line break and (.*)$ then consumed the WHOLE of the next line as
      // item 1's reason - which silently deleted every NO that followed a YES and
      // recorded it as "the judge did not answer for this item". On the first
      // entry judged that turned 37 real refusals into 64, and the lost answers
      // were the ones carrying the reason.
      const lines = new Map([...text.matchAll(/^[ \t]*(\d+)[ \t]*[:.)-][ \t]*(YES|NO)\b[ \t-]*(.*)$/gim)]
        .map((m) => [Number(m[1]), { ok: m[2].toUpperCase() === "YES", why: m[3].trim().slice(0, 120) }]));
      batch.forEach((it, i) => {
        const line = lines.get(i + 1);
        verdicts.push({
          sentence: it.sentence.slice(0, 180),
          markers: it.markers,
          // An unparseable answer is NOT a pass. A judge that did not answer has
          // not approved anything.
          ok: line?.ok ?? false,
          why: line ? line.why : "the judge did not answer for this item",
        });
      });
    }
    const refused = verdicts.filter((v) => !v.ok);
    results[entry.slug] = {
      slug: entry.slug,
      // The verdict is bound to the body that was read. repair-prose.mjs rewrites
      // prose.json in place, so a slug alone would let a rewritten body inherit the
      // previous body's approval.
      bodyHash: bodyHash(entry.body),
      judgedBy,
      writtenBy: entry.provider ?? null,
      sentences: verdicts.length,
      refused: refused.length,
      // Every refusal, not a sample. prune-judged.mjs deletes the refused
      // sentences and keeps the entry, so a list of five would have silently
      // published the other fifty-seven - on 1 January 2027 one entry came
      // back with 62 refusals and this field held 5 of them.
      refusedSentences: refused,
      verdict: verdicts.length > 0 && refused.length === 0 ? "pass" : "fail",
    };
  } catch (error) {
    results[entry.slug] = { slug: entry.slug, bodyHash: bodyHash(entry.body), verdict: "error", error: String(error.message).slice(0, 160) };
  }
  writeFileSync(OUT, JSON.stringify(results, null, 1));
  const r = results[entry.slug];
  console.log(`  ${index + 1}/${candidates.length} ${entry.slug}: ${r.verdict}${r.refused ? ` (${r.refused}/${r.sentences} refused, judge ${r.judgedBy})` : ""}`);
}

const all = Object.values(results);
console.log(`\n${all.filter((r) => r.verdict === "pass").length} pass, ${all.filter((r) => r.verdict === "fail").length} fail, ${all.filter((r) => r.verdict === "error").length} error`);
