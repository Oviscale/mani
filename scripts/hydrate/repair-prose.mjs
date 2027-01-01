// Rewrites the entries the validator rejected, telling the model exactly what it
// got wrong.
//
// A rejected entry is not a failed node. The three defects that actually occur are
// specific and fixable: too few distinct sources cited, sentences carrying a name
// or a date with no marker, and a name that appears in no cited page. Each is
// quoted back verbatim, so the second attempt is a correction rather than another
// guess.
//
//   doppler run ... -- node repair-prose.mjs <prose.json> <report.json> <sources.json>
//
// An <expanded.json> argument used to be documented and read into a variable that
// nothing then used. Removed 2027-01-01 rather than left as a parameter that does
// nothing.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
const [PROSE, REPORT, SOURCES] = argv;
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const LIMIT = Number(flag("--limit") ?? 0) || Infinity;
const PROVIDERS = (flag("--providers") ?? "groq,mistral,openrouter").split(",").filter(Boolean);

const CALL = "C:/Users/eetad/Apps 2/Operations/harness/sandbox-llm-gate/scripts/call.mjs";
const TMP = path.join(path.dirname(PROSE), "repairs");
mkdirSync(TMP, { recursive: true });

const prose = JSON.parse(readFileSync(PROSE, "utf8"));
const reports = new Map(JSON.parse(readFileSync(REPORT, "utf8")).map((r) => [r.slug, r]));
const sources = new Map(JSON.parse(readFileSync(SOURCES, "utf8")).map((s) => [s.slug, s]));

const cooldown = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A hard character cut lands mid-word and the model copies what it is shown: two
// entries carried "the Upper Pal" and "Madcheste" from a 700-character slice.
function clip(text, limit) {
  if (text.length <= limit) return text;
  const head = text.slice(0, limit);
  const stop = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  if (stop > limit * 0.6) return head.slice(0, stop + 1);
  const space = head.lastIndexOf(" ");
  return space > 0 ? head.slice(0, space) : head;
}

async function callModel(promptText, slug) {
  const promptFile = path.join(TMP, `${slug}.txt`);
  const outFile = path.join(TMP, `${slug}.out.txt`);
  writeFileSync(promptFile, promptText, "utf8");
  let lastError = "no provider tried";
  for (let round = 0; round < 3; round += 1) {
    for (const provider of PROVIDERS) {
      if (Date.now() < (cooldown.get(provider) ?? 0)) continue;
      try {
        execFileSync(process.execPath, [CALL, "--provider", provider, "--expect", "3000", "--prompt-file", promptFile, "--output", outFile], {
          stdio: ["ignore", "pipe", "pipe"], timeout: 180_000,
        });
        const text = readFileSync(outFile, "utf8").trim();
        if (text.length > 400) return { text, provider };
        lastError = `${provider}: ${text.length} characters back`;
      } catch (error) {
        const detail = `${error.stdout ?? ""}${error.stderr ?? ""}`;
        lastError = `${provider}: ${detail.slice(-160).replace(/\s+/g, " ")}`;
        if (/429/.test(detail)) cooldown.set(provider, Date.now() + 65_000);
      }
    }
    const next = Math.min(...PROVIDERS.map((p) => cooldown.get(p) ?? 0));
    if (round < 2) await sleep(Math.min(Math.max(2000, next - Date.now()), 70_000));
  }
  throw new Error(lastError);
}

function faults(report, refCount) {
  const out = [];
  // NOT "spread citations across 14 numbers". That instruction is what produced the
  // defect this pass exists to repair: told to spread them, the model attached a
  // fact from source 1 to source 19, and 24 of 25 entries came back mis-cited. The
  // count is met by writing material that genuinely comes from each page, which is
  // what the Connections section is for.
  if (report.distinctSources < 12) {
    out.push(`You cited only ${report.distinctSources} distinct sources, and at least 12 are needed. Do NOT spread the existing citations across more numbers - that would attach a fact to a page that does not contain it. Instead end the entry with a "## Connections" section holding one short paragraph per source from [2] to [${refCount}], each written from that page's own text and citing its own number. Where a sentence there names the subject, cite the subject's page as well, written like [1, 7].`);
  }
  if (report.missing.includes("sections")) out.push("There were too few sections. Write at least six, each under its own ## heading.");
  if (report.missing.includes("words")) out.push("The entry was too short. Write at least 1000 words.");
  if (report.uncitedSentences > 0) {
    out.push(`${report.uncitedSentences} sentences contain a name, date or number but end with no [n] marker. Every one of them must carry a marker.`);
  }
  if (report.ungrounded > 0) {
    const names = [...new Set(report.ungroundedExamples.flatMap((e) => e.missing))];
    out.push(`These appear in none of the sources cited by the sentence they are in: ${names.join(", ")}. A marker has already been corrected automatically wherever a fetched page did support the sentence, so what is left is not a citation slip. Either delete the sentence or rewrite it to say only what one of the listed pages says.`);
  }
  // A year is a number, and a year in no cited page is the commonest invention of
  // the three: a correct fact dated to the wrong year reads as sourced and is not.
  if (report.inventedYears > 0) {
    const years = [...new Set((report.inventedYearExamples ?? []).flatMap((e) => e.years ?? []))];
    out.push(`${report.inventedYears} sentences give a year that appears in no page they cite${years.length ? ` (${years.join(", ")})` : ""}. Remove the year or cite the page that states it. Do not guess a date.`);
  }
  if (report.markersOutOfRange > 0) out.push(`Some markers point past the end of the list. The highest source number is [${refCount}].`);
  if (report.bannedPhrases.length) out.push("Do not write about the sources, the research or Wikipedia.");
  return out;
}

const failing = prose.filter((p) => {
  const r = reports.get(p.slug);
  if (!p.body || !r) return false;
  return !(r.layerIgnoringImages === 1 && r.ungrounded === 0 && r.inventedYears === 0
    && r.uncitedSentences === 0 && r.bannedPhrases.length === 0 && r.markersOutOfRange === 0);
}).slice(0, LIMIT);

console.log(`${failing.length} entries to repair`);

let fixed = 0;
for (const [index, entry] of failing.entries()) {
  const report = reports.get(entry.slug);
  const node = sources.get(entry.slug);
  const faultList = faults(report, entry.references.length);
  const prompt = `You wrote the encyclopaedia entry below. It was checked against its sources and rejected.

WHAT IS WRONG
${faultList.map((f, i) => `${i + 1}. ${f}`).join("\n")}

Rewrite the entry so that none of those remain true. Keep everything that was
correct. Use ONLY the sources listed at the end; they are the same ones you had.
Output the corrected entry and nothing else.

THE ENTRY AS IT STANDS
${entry.body}

SOURCES
${entry.references.map((r, i) => {
    // entry.sourceText is what the writer was actually shown, in the same order as
    // the markers. The previous version looked the page up in expanded.pages by its
    // RESOLVED title while that map is keyed by the title ASKED for, so every
    // redirected source - and there are many - reached the rewrite prompt empty,
    // and the model was told to correct a citation against a blank page.
    const text = entry.sourceText?.[i] ?? (i === 0 ? (node?.extract ?? "") : "");
    return `[${i + 1}] ${r.title}\n${clip(text, i === 0 ? 7000 : 700)}`;
  }).join("\n\n")}
`;

  try {
    const { text, provider } = await callModel(prompt, entry.slug);
    entry.body = text;
    entry.provider = `${provider} (repaired)`;
    fixed += 1;
  } catch (error) {
    entry.repairFailed = String(error.message).slice(0, 160);
  }
  writeFileSync(PROSE, JSON.stringify(prose));
  if ((index + 1) % 5 === 0) console.log(`  ${index + 1}/${failing.length} rewritten`);
}

writeFileSync(PROSE, JSON.stringify(prose));
console.log(`rewrote ${fixed} of ${failing.length}`);
