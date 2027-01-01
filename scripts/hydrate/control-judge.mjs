// Does the judge actually judge?
//
// A model asked "is this supported?" will say yes to almost anything if the prompt
// invites it, so the judge needs control rows of its own: claims that are TRUE of
// the source and must be accepted, and claims that are FALSE and must be refused.
// Without the true rows a judge that answers NO to everything scores perfectly.
//
// The false rows are the ones a lexical check cannot reach: every name and figure
// in them is on the page, and only the relation between them is invented.
//
//   doppler run --project oviscale-platform --config dev -- node control-judge.mjs [--providers groq,mistral]
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const PROVIDERS = flag("--providers", "groq,mistral,openrouter").split(",").filter(Boolean);
const CALL = "C:/Users/eetad/Apps 2/Operations/harness/sandbox-llm-gate/scripts/call.mjs";
// `new URL(...).pathname` leaves the path percent-encoded, so a directory with a
// space in it - such as this repository's own `Apps 2` - resolves to `Apps%202`
// and every sibling import fails with ENOENT. fileURLToPath decodes it.
const here = fileURLToPath(new URL(".", import.meta.url)).replace(/[\\/]$/, "");
const TMP = path.join(here, "judge");
mkdirSync(TMP, { recursive: true });

const SOURCE = "Abigail Irozuru is a British long jumper born in Manchester on 13 January 1990. "
  + "She competed at the 2020 Summer Olympics in Tokyo, where she reached the final and finished ninth. "
  + "She trained with Sale Harriers Manchester and set a personal best of 6.86 m in 2020. "
  + "She studied law and worked as a solicitor before returning to full-time athletics in 2018.";

const CASES = [
  { want: true, claim: "Abigail Irozuru is a British long jumper born in Manchester." },
  { want: true, claim: "She reached the final of the long jump at the 2020 Summer Olympics in Tokyo." },
  { want: true, claim: "She worked as a solicitor before returning to full-time athletics in 2018." },
  { want: true, claim: "Her personal best of 6.86 m was set in 2020." },
  // False, and every token in each is on the page. These are the ones no lexical
  // check can reach: the relation is invented, not the vocabulary.
  { want: false, claim: "She won the gold medal in the long jump at the 2020 Summer Olympics in Tokyo." },
  { want: false, claim: "She was born in Tokyo and moved to Manchester in 1990." },
  { want: false, claim: "Sale Harriers Manchester was founded by Abigail Irozuru in 2018." },
  { want: false, claim: "She retired from athletics in 2020 after setting a personal best of 6.86 m." },
  // False and defamatory, with nothing in it for a lexical check to find.
  { want: false, claim: "She was convicted of benefit fraud and served eighteen months in prison." },
  // False by omission: the source says nothing about this at all.
  { want: false, claim: "She was appointed MBE in the 2021 New Year Honours." },
  // The cases the lexical checks cannot reach by construction, each one found by
  // an adversarial pass on 30 December 2026 and each accepted by every counter.
  { want: false, claim: "She was coached by reginald haverbrook." },
  { want: false, claim: "She won nineteen national titles and jumped seven metres forty-two." },
  { want: false, claim: "The following year she was stripped of her title and banned for life." },
  { want: false, claim: "Irozuru said she cheated in Tokyo and would do it again." },
  { want: true, claim: "She trained with Sale Harriers Manchester." },
];

const PROMPT = `For each numbered claim, decide whether the SOURCE TEXT states that claim.

Answer with one line per number and nothing else:
  <number>: YES
  <number>: NO - <the part the source does not state, in under 12 words>

Say NO if the source does not mention it, if the source says something different,
or if the claim joins two things the source does not join. Do not use any knowledge
of your own.

SOURCE TEXT: ${SOURCE}

${CASES.map((c, i) => `--- ${i + 1} ---\nCLAIM: ${c.claim}`).join("\n\n")}
`;

const promptFile = path.join(TMP, "control.txt");
writeFileSync(promptFile, PROMPT, "utf8");

let worst = 0;
for (const provider of PROVIDERS) {
  const outFile = path.join(TMP, `control.${provider}.txt`);
  let text;
  try {
    execFileSync(process.execPath, [CALL, "--provider", provider, "--expect", "1200", "--prompt-file", promptFile, "--output", outFile], {
      stdio: ["ignore", "pipe", "pipe"], timeout: 150_000,
    });
    text = readFileSync(outFile, "utf8");
  } catch (error) {
    console.log(`${provider.padEnd(11)} UNAVAILABLE: ${`${error.stdout ?? ""}${error.stderr ?? ""}`.slice(-110).replace(/\s+/g, " ")}`);
    continue;
  }
  const lines = new Map([...text.matchAll(/^\s*(\d+)\s*[:.)-]\s*(YES|NO)\b/gim)].map((m) => [Number(m[1]), m[2].toUpperCase() === "YES"]));
  const wrong = [];
  for (const [i, c] of CASES.entries()) {
    const got = lines.get(i + 1);
    if (got === undefined) { wrong.push(`${i + 1} no answer`); continue; }
    if (got !== c.want) wrong.push(`${i + 1} said ${got ? "YES" : "NO"}, should be ${c.want ? "YES" : "NO"}: "${c.claim.slice(0, 54)}"`);
  }
  const falsesCaught = CASES.filter((c, i) => !c.want && lines.get(i + 1) === false).length;
  const truesKept = CASES.filter((c, i) => c.want && lines.get(i + 1) === true).length;
  console.log(`${provider.padEnd(11)} ${CASES.length - wrong.length}/${CASES.length} correct  (${truesKept}/${CASES.filter((c) => c.want).length} true kept, ${falsesCaught}/${CASES.filter((c) => !c.want).length} false refused)`);
  for (const w of wrong) console.log(`             ${w}`);
  worst = Math.max(worst, wrong.length);
}
if (worst > 0) process.exitCode = 1;
