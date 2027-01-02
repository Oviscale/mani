// Writes the hydrated body for each node from the pages fetched in this run, and
// nothing else.
//
// The model never supplies facts. It is given the subject's own Wikipedia article
// and the articles that article's lead section links to, each numbered, and it may
// only restate what those texts say, with an [n] marker on every sentence. Every
// number it can use maps to a page whose text is in the prompt, so a citation
// cannot point at something unread. Anything it writes is then checked against the
// repository's own grader and a grounding test before it is allowed near the
// database.
//
// Run it under the gate's credentials, which is where the provider key lives:
//   doppler run --project oviscale-platform --config dev -- \
//     node build-prose.mjs <sources.json> <expanded.json> <out.json> [--limit N] [--only slug]
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";


const argv = process.argv.slice(2);
const [SOURCES, EXPANDED, OUT] = argv;
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const LIMIT = Number(flag("--limit") ?? 0) || Infinity;
const ONLY = (flag("--only") ?? "").split(",").filter(Boolean);
// Rotated, not chosen. One free-tier provider cannot carry 227 long prompts: Groq
// answered the first call in 443ms and returned HTTP 429 on the fourth, because the
// limit is tokens per minute and each prompt here is several thousand. Rotating
// spends four separate allowances instead of one, and a provider that 429s is
// rested rather than retried.
// Measured on a real prompt, 30 December 2026: groq answered in 4.7s, mistral in
// 6.1s, openrouter in 12.2s. Cerebras returns HTTP 402 and gemini truncates even
// with the budget raised, so neither is in the rotation.
//
// Mistral was dropped from the default on 1 January 2027, on the judge's own
// numbers over 51 bodies checked sentence by sentence against their cited
// sources: mistral 25 bodies, mean 57.1% of sentences refused, 24 of 25 over the
// one-third guard; openrouter 13 bodies, mean 0.6% refused, none over the guard;
// groq 1 body, 7.1%. The prompt was identical for all three, so the instruction
// is not the cause - one mistral body said "his father sent him to Brussels in
// 1842" where the cited source says Manchester. It stays available to
// --providers for a run that wants it.
const PROVIDERS = (flag("--providers") ?? "groq,openrouter").split(",").filter(Boolean);
const cooldown = new Map();

const CALL = "C:/Users/eetad/Apps 2/Operations/harness/sandbox-llm-gate/scripts/call.mjs";
const TMP = path.join(path.dirname(OUT), "prompts");
mkdirSync(TMP, { recursive: true });

const sources = JSON.parse(readFileSync(SOURCES, "utf8"));
const expanded = JSON.parse(readFileSync(EXPANDED, "utf8"));
const today = new Date().toISOString().slice(0, 10);

// A hard character cut lands mid-word, and the model copies what it is shown: two
// entries carried "the Upper Pal" and "Madcheste" because the linked page's text
// was sliced at 700 characters in the middle of "Palaeolithic" and "Madchester".
// Cut at the last sentence end, or failing that the last space.
function clip(text, limit) {
  if (text.length <= limit) return text;
  const head = text.slice(0, limit);
  const stop = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  if (stop > limit * 0.6) return head.slice(0, stop + 1);
  const space = head.lastIndexOf(" ");
  return space > 0 ? head.slice(0, space) : head;
}

import { subjectMatches, duplicateArticles } from "./subject-match.mjs";
// A skip is a record of one attempt, not a verdict. See resume-set.mjs: the old
// resume set held every slug in the output file, so a row skipped under an older
// guard or an older source fetch was never looked at again.
import { writtenSlugs, upsertResult } from "./resume-set.mjs";
// Sourcing widened beyond Wikipedia on 1 January 2027, so the publisher is no
// longer a constant. See prose-sources.mjs.
import { buildSources } from "./prose-sources.mjs";
import { wordTarget } from "./word-target.mjs";
import { enoughSources } from "./source-floor.mjs";

const PROMPT = (node, refs) => `You are writing an encyclopaedia entry for a Manchester knowledge graph.

SUBJECT: ${node.label}
CATEGORY: ${node.category}

You have ${refs.length} numbered sources below. Write the entry using ONLY what those
sources say. You have no other knowledge of this subject and must not use any.

RULES
- THE CITATION RULE, WHICH MATTERS MORE THAN EVERY OTHER RULE HERE: every
  sentence you write ends with a citation marker like [3], naming the source that
  statement came from. Every single sentence, with no exceptions. The FIRST
  sentence of the entry carries one. The last one carries one. A sentence with no
  name or date in it still carries one. A sentence you cannot cite is a sentence
  you must not write.
- CITE THE SOURCE THE FACT CAME FROM, never a different one. Most of what you
  know about the subject itself is in source [1], so most of the main body cites
  [1]. Do NOT scatter other numbers through it to look well sourced: a fact from
  [1] carrying the marker [9] is the worst mistake you can make here.
- The entry ENDS with a section headed "## Connections". Under it write one short
  paragraph for EACH of the sources [2] to [${refs.length}] in turn. Each paragraph
  says what that thing is and how it relates to the subject, and every sentence in
  it cites ONLY that source's own number. That is where the breadth comes from,
  and it is honest because each paragraph is written from the page it names.
- British English. Plain, factual, no opinion, no promotion.
- Open with two or three sentences of summary, under no heading. Those sentences
  carry markers like all the others.
- Then at least 5 sections about the subject, each introduced by a line of the
  form "## Heading", drawn from source [1].
- A heading carries no marker, so a heading must contain no name that is not in
  the sources, and a heading is a short label, never a sentence.
- At least ${wordTarget(refs.length)} words in total. That figure scales with the
  number of sources: a thin subject is written short rather than padded, because
  padding is what the judge refuses.
- Never join two facts the source does not join. If one source says she competed
  at a games and another says she won a medal elsewhere, do not write that she won
  a medal at those games.
- Only use source numbers from 1 to ${refs.length}. There is no source ${refs.length + 1}.
- Do not name a person, place, building, award or organisation that does not
  appear in the source you cite for it. If you know something about this subject
  that is not in the sources below, leave it out.
- Spell every name exactly as the source spells it, with its capital letters. Do
  not introduce an abbreviation or an initialism the source does not use.
- Never write about the sources, the research, Wikipedia, or this task. Never write
  "this article", "according to the sources", or "little is known".
- If the sources do not support a section you wanted, write a different section.
- Output the entry text and NOTHING else: no preamble, no JSON, no code fence, and
  no list of the sources you used at the end. Do not write a line beginning
  "Sources used".

SOURCES
${refs.map((r, i) => `[${i + 1}] ${r.title}\n${clip(r.text ?? "", i === 0 ? 7000 : 700)}`).join("\n\n")}
`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function callModel(promptText, slug) {
  const promptFile = path.join(TMP, `${slug}.txt`);
  const outFile = path.join(TMP, `${slug}.out.txt`);
  writeFileSync(promptFile, promptText, "utf8");

  let lastError = "no provider tried";
  for (let round = 0; round < 3; round += 1) {
    for (const provider of PROVIDERS) {
      const restUntil = cooldown.get(provider) ?? 0;
      if (Date.now() < restUntil) continue;
      try {
        // --expect 3000, not the gate's 256-token default. Reasoning tokens come out
        // of the completion budget first, so the default returned HTTP 200 with
        // finish_reason "length" on every provider and read as three dead providers.
        execFileSync(process.execPath, [CALL, "--provider", provider, "--expect", "3000", "--prompt-file", promptFile, "--output", outFile], {
          stdio: ["ignore", "pipe", "pipe"],
          timeout: 180_000,
        });
        const text = readFileSync(outFile, "utf8").trim();
        if (text.length > 400) return { text, provider };
        lastError = `${provider}: ${text.length} characters back`;
      } catch (error) {
        const detail = `${error.stdout ?? ""}${error.stderr ?? ""}`;
        lastError = `${provider}: ${detail.slice(-160).replace(/\s+/g, " ")}`;
        // A rate limit is not a dead provider; it is a provider that needs a minute.
        if (/429/.test(detail)) cooldown.set(provider, Date.now() + 65_000);
      }
    }
    // Every provider is resting. Wait for the shortest cooldown rather than spinning.
    const next = Math.min(...PROVIDERS.map((p) => cooldown.get(p) ?? 0));
    const wait = Math.max(2000, next - Date.now());
    if (round < 2) await sleep(Math.min(wait, 70_000));
  }
  throw new Error(lastError);
}

const results = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : [];
const have = writtenSlugs(results);

// A "Picture Archive" node is a photograph OF a place, labelled with the place's
// name, so the subject gate passes it and hydrating it would publish the building's
// encyclopaedia entry under a photograph's record.
const ARCHIVE_CATEGORY = "Picture Archive";
const eligible = sources.filter((s) => s.extract && s.extract.length > 400
  && s.category !== ARCHIVE_CATEGORY && subjectMatches(s.label, s.resolvedTitle, s));
// Two nodes resolving to one article would be given the same text under different
// names. Both are dropped; neither is guessed at.
const sharedSlugs = new Set(duplicateArticles(eligible).flatMap((d) => d.slugs));

const candidates = sources
  .filter((s) => s.extract && s.extract.length > 400 && expanded.nodes?.[s.slug])
  .filter((s) => s.category !== ARCHIVE_CATEGORY)
  .filter((s) => !sharedSlugs.has(s.slug))
  .filter((s) => ONLY.length === 0 || ONLY.includes(s.slug))
  .filter((s) => !have.has(s.slug))
  .slice(0, LIMIT);

console.log(`${candidates.length} nodes to write (${results.length} already written)`);

let rejected = 0;
for (const [index, node] of candidates.entries()) {
  if (!subjectMatches(node.label, node.resolvedTitle, node)) {
    upsertResult(results, { slug: node.slug, skipped: "the fetched article is about a different subject", resolvedTitle: node.resolvedTitle });
    rejected += 1;
    continue;
  }
  const refs = buildSources(node, expanded, today);
  if (!enoughSources(refs.length)) {
    upsertResult(results, { slug: node.slug, skipped: `only ${refs.length} readable sources`, resolvedTitle: node.resolvedTitle });
    rejected += 1;
    continue;
  }
  try {
    const { text: body, provider } = await callModel(PROMPT(node, refs), node.slug);
    upsertResult(results, {
      slug: node.slug,
      label: node.label,
      resolvedTitle: node.resolvedTitle,
      provider,
      body,
      // The reference keeps everything but its source text, which is stored
      // separately in sourceText. Written as an explicit delete rather than a
      // rest-destructure, because the destructured `text` reads as an unused
      // variable to the linter and the repo's gate allows no warnings.
      references: refs.map((r) => { const copy = { ...r }; delete copy.text; return copy; }),
      sourceText: refs.map((r) => r.text ?? ""),
    });
  } catch (error) {
    upsertResult(results, { slug: node.slug, skipped: `model call failed: ${String(error.message).slice(0, 120)}` });
    rejected += 1;
  }
  writeFileSync(OUT, JSON.stringify(results));
  if ((index + 1) % 5 === 0) console.log(`  ${index + 1}/${candidates.length} written (${rejected} skipped)`);
}

writeFileSync(OUT, JSON.stringify(results));
console.log(`\nwrote ${OUT}: ${results.filter((r) => r.body).length} bodies, ${results.filter((r) => r.skipped).length} skipped`);
