// Does the control actually bite? Each mutation kills ONE mechanism in a copy of the
// validator and runs the control against it. A mutation that leaves the control
// green means the control was counting something else.
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, copyFileSync, rmSync } from "node:fs";

const here = fileURLToPath(new URL(".", import.meta.url)).replace(/[\\/]$/, "");
const LIVE = `${here}/validate-prose.mjs`;
const BACKUP = `${here}/validate-prose.backup.mjs`;
const src = readFileSync(LIVE, "utf8");
copyFileSync(LIVE, BACKUP);

const MUTATIONS = [
  ["ungrounded: never report a missing name", 'const missingNames = checkedNouns.filter', 'const missingNames = [] || checkedNouns.filter'],
  ["ungrounded: never report a missing number", 'const missingNumbers = numbers.filter', 'const missingNumbers = [] || numbers.filter'],
  ["inventedYears: never report a missing year", 'const missingYears = years.filter', 'const missingYears = [] || years.filter'],
  ["uncitedSentences: never require a marker", 'const uncited = scored.flatMap', 'const uncited = [] || scored.flatMap'],
  ["markersOutOfRange: never check the range", 'const overMarker = markersIn(entry.body).filter', 'const overMarker = [] || markersIn(entry.body).filter'],
  ["bannedPhrases: never test the phrasing", 'const banned = BANNED.filter', 'const banned = [] || BANNED.filter'],
  ["pool: put source 1 back in every sentence's pool", 'const rawPool = markers.map((i) => sourceTexts[i - 1] ?? "").join(" ");', 'const rawPool = markers.map((i) => sourceTexts[i - 1] ?? "").concat(sourceTexts[0] ?? "").join(" ");'],
  ["markers: a multi-source marker is not parsed", 'for (const m of text.matchAll(/\\[\\s*(\\d+(?:\\s*[,;&]\\s*\\d+)*)\\s*\\]/g)) {', 'for (const m of text.matchAll(/\\[(\\d+)\\]/g)) {'],
  ["numbers: the pool keeps its thousands separators", 'const pool = rawPool.replace(/(\\d)[,\\u202f\\u00a0\\u2009 ](?=\\d{3}\\b)/g, "$1");', 'const pool = rawPool;'],
  // Two mutations were removed here, not silently: welding "and" into a name run,
  // and keeping a leading "The". Both became EQUIVALENT once a multi-word run was
  // reported only when one of its own words is missing - under either spelling the
  // components are present, so nothing is flagged and no witness input can tell
  // the versions apart. The fixes stay because the parse is still wrong; the
  // mutations go because a mutant with no observable difference is not evidence.
  ["headings: stop checking them", 'const headings = headingsOf(entry.body)', 'const headings = [] || headingsOf(entry.body)'],
  ["matching: substrings count again", 'function boundedIn(haystack, needle) {', 'function boundedIn(haystack, needle) { return haystack.toLowerCase().includes(String(needle).toLowerCase());'],
  ["names: Latin-1 range instead of Unicode classes", 'const NAME_RUN = /(?<![\\p{L}\\p{N}])\\p{Lu}', 'const NAME_RUN = /\\b[A-Z\\u00c0-\\u00de]'],
  ["numbers: the decimal point is a wildcard again", 'const escapeRe = (text) => text.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&");', 'const escapeRe = (text) => text;'],
  ["clauses: a semicolon no longer splits a claim", 'export function clausesOf(sentence) {', 'export function clausesOf(sentence) { return [];'],
  ["headings: a long heading is exempt again", 'if (words.split(/\\s+/).length > 8) { out.push(words); continue; }', ''],
  ["numbers: a length floor comes back", 'if (!digits) continue;', 'if (digits.length < 2) continue;'],
  ["units: only the listed suffixes again", '([\\p{L}]{1,4})?(?![\\p{L}\\p{N}])/gu', '(s|st|nd|rd|th|km|m)?(?![\\p{L}\\p{N}])/gu'],
  ["sentences: split on every full stop again", 'if (ABBREVIATION.test(current.trim())) { current += " "; continue; }', ''],
  // The four mechanisms added on 30 December 2026, after four false positives were
  // reproduced against real entries. Each is mutated here so that removing it turns
  // the control red rather than quietly making the validator strict again.
  ["abbreviations: a company suffix ends a sentence again", '|Bros|Inc|Ltd|Co|Corp|plc|Univ|Mt|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec', ''],
  ["bold: a title line is an assertion again", 'const bold = BOLD_LABEL.exec(line.trim());', 'const bold = null;'],
  ["inflection: the page must spell the word exactly as the entry does", 'boundedInLoose(poolLower, name.toLowerCase())', 'boundedIn(poolLower, name.toLowerCase())'],
  ["units: a unit on the page's own figure makes it a different figure", '|| (suffix ? false : unit.test(pool))', ''],
  // The heading relaxation of 30 December 2026: a heading word is reported only
  // when the entry's own prose never uses it either.
  ["headings: a heading word is checked even when the entry uses it", 'missing: g.missing.filter((w) => !inBody(bodyText, w))', 'missing: g.missing'],
  ["headings: asterisks stay part of the first word", '.replace(/^\\*\\*(.*?)\\*\\*$/, "$1").trim()', '.trim()'],
];

let survived = 0;
for (const [name, from, to] of MUTATIONS) {
  if (!src.includes(from)) { console.log(`SKIP      ${name} (anchor not found - the mutation is stale)`); survived += 1; continue; }
  writeFileSync(LIVE, src.replace(from, to), "utf8");
  let out = "";
  let code = 0;
  try {
    out = execFileSync(process.execPath, [`${here}/control-validate.mjs`], { encoding: "utf8", cwd: process.cwd() });
  } catch (e) { code = 1; out = `${e.stdout ?? ""}`; }
  const red = [...out.matchAll(/^FAIL {2}(\S+)/gm)].map((m) => m[1]);
  const accepted = [...out.matchAll(/^ACCEPTED - STILL BROKEN {2}(.*)$/gm)].map((m) => m[1]);
  const caught = code !== 0;
  if (!caught) survived += 1;
  console.log(`${caught ? "KILLED  " : "SURVIVED"}  ${name}`);
  if (caught) console.log(`            red: ${[...red, ...accepted.map((a) => `accepted "${a}"`)].join("; ") || "(baseline no longer clean)"}`);
}
copyFileSync(BACKUP, LIVE);
rmSync(BACKUP);
// Re-run the control on the RESTORED file. Without this the sweep left
// control-marker.json describing its last mutant - "pass": false against a hash
// that matches nothing - and the next run of build-manifests would have been
// blocked by a stale verdict about code that no longer exists.
try { execFileSync(process.execPath, [`${here}/control-validate.mjs`], { cwd: process.cwd(), stdio: "ignore" }); } catch { /* the control reports its own failure */ }
console.log(`\n${MUTATIONS.length - survived} of ${MUTATIONS.length} mutations killed by the control`);
if (survived) process.exitCode = 1;
