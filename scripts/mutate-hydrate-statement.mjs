// Mutation testing for the media-dimension url guard in buildHydrateStatement.
//
// The guard exists because a new lead image whose size did not resolve used to
// leave the PREVIOUS image's media_width/media_height standing behind the new
// media_url, so heroFit scaled against an image that was no longer on the page.
//
// Every mutant below was written by groq (openai/gpt-oss-120b) on 1 January 2027
// from the changed source alone, not by the author of the pins - per
// ~/.claude/rules/deterministic-testing.md, a mutant you wrote yourself is a
// mutant you already had in mind. The honest qualifier, added after an
// adversarial review on the same day: the prompt NAMED the operators to attack,
// so groq typed these ten but the pin author chose the targets, and six of them
// edit the single guard template line that one pin matches in full, so those six
// die by construction. `tsc --noEmit` is run as a second gate because the vitest
// runner strips types and would not notice a type error; in the recorded round
// every mutant was killed by a pin and none needed it. Which gate killed each one
// is printed, so that stays visible rather than assumed.
import { readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { assertGreenBaseline } from "./mutation-baseline.mjs";

const P = fileURLToPath(new URL("../src/lib/db/hydrate-statement.ts", import.meta.url));
const SIDECAR = `${P}.pre-mutation`;
const REPO = fileURLToPath(new URL("../", import.meta.url));
const PINS = ["tests/unit/hydrate-statement.test.ts", "tests/unit/hydrate-script-apply-path.test.ts"];
const NPX = process.platform === "win32" ? "npx.cmd" : "npx";

const original = readFileSync(P);
const text = original.toString("utf8");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const before = sha(original);
// On disk BEFORE the first mutation: a harness killed mid-run restores nothing
// from memory. A sidecar left behind means the PREVIOUS run was killed mid-mutation
// and the live file may be a mutant, so overwriting it here would destroy the only
// good copy. Refuse instead, and say how to recover.
if (existsSync(SIDECAR)) {
  console.error(`A sidecar already exists at ${SIDECAR}.`);
  console.error("That means an earlier run did not finish. The live file may be a mutant.");
  console.error("Restore it (copy the sidecar over the source, or `git checkout` the source), delete the sidecar, then run again. Nothing was scored.");
  process.exit(1);
}
writeFileSync(SIDECAR, original);

/** groq's ten, verbatim. */
const MUTANTS = [
  ["1 usableDim becomes an OR", '&& Number.isFinite(n) &&', '&& Number.isFinite(n) ||'],
  ["2 zero counts as a usable dimension", 'n > 0', 'n >= 0'],
  ["3 the guard never arms", 'unresolvedSize = true;', 'unresolvedSize = false;'],
  ["4 the guard arms for any lead", 'if (lead && unresolvedSize) {', 'if (lead || unresolvedSize) {'],
  ["5 only the width is guarded", '["media_width", "media_height"]', '["media_width"]'],
  ["6 the guard compares against null", 'params.push(lead.url);', 'params.push(null);'],
  ["7 distinct-from becomes equality", 'entities.media_url is distinct from $${params.length}', 'entities.media_url = $${params.length}'],
  ["8 the guard writes zero, not null", 'then null', 'then 0'],
  ["9 half a pair is written", 'if (usableDim(lead.width) && usableDim(lead.height)) {', 'if (usableDim(lead.width) || usableDim(lead.height)) {'],
  ["10 usableDim tests for a string", 'typeof n === "number" && Number.isFinite(n) && n > 0;', 'typeof n === "string" && Number.isFinite(n) && n > 0;'],
  // An ELEVENTH, written by the adversarial review rather than by groq or by the
  // pin author, and it SURVIVED the first round: no fixture supplied Infinity or
  // NaN, so dropping the finiteness check changed nothing any pin could see. The
  // "refuses a non-finite dimension" pin exists to kill it, and this row is how
  // that pin was ever observed to fail.
  ["11 usableDim drops the finiteness check", "&& Number.isFinite(n) && n > 0;", "&& n > 0;"],
];

// A `find` that appears more than once would mutate only its first occurrence and
// score something other than what it says.
for (const [why, find] of MUTANTS) {
  const hits = text.split(find).length - 1;
  if (hits !== 1) {
    console.error(`AMBIGUOUS MUTANT ${why}: "${find}" appears ${hits} times. Nothing was scored.`);
    rmSync(SIDECAR, { force: true });
    process.exit(1);
  }
}

const runPins = () => {
  try { return execFileSync(NPX, ["vitest", "run", ...PINS], { cwd: REPO, encoding: "utf8", shell: true }); }
  catch (e) { return `${e.stdout ?? ""}${e.stderr ?? ""}`; }
};
const runTsc = () => {
  try { execFileSync(NPX, ["tsc", "--noEmit"], { cwd: REPO, encoding: "utf8", shell: true }); return true; }
  catch { return false; }
};

// Nothing is scored until the pin passes against the unmutated file.
assertGreenBaseline({ repo: REPO, pins: PINS, extra: [["tsc --noEmit", () => { if (!runTsc()) throw new Error("tsc is red"); }]] });

let survived = 0;
for (const [why, find, replace] of MUTANTS) {
  const mutated = text.replace(find, replace);
  if (mutated === text) { console.log(`NOT APPLIED  ${why}`); survived++; continue; }
  writeFileSync(P, mutated);
  const out = runPins();
  const ran = /Test Files\s+\d+ (passed|failed)/.test(out);
  const pinFailed = /Test Files\s+\d+ failed/.test(out);
  const typeOk = pinFailed ? null : runTsc();
  writeFileSync(P, original);
  if (ran && pinFailed) console.log(`killed  by pin   ${why}`);
  else if (!ran) { console.log(`NOT A KILL       ${why} - the pin never finished`); survived++; }
  else if (typeOk === false) console.log(`killed  by tsc   ${why}`);
  else { console.log(`SURVIVED         ${why}`); survived++; }
}

const after = sha(readFileSync(P));
if (before === after) rmSync(SIDECAR, { force: true });
console.log(`\nlive file sha256 ${before.slice(0, 16)} -> ${after.slice(0, 16)} ${before === after ? "(restored, byte for byte)" : `(CHANGED - restore from ${SIDECAR})`}`);
console.log(`${MUTANTS.length} mutants, ${MUTANTS.length - survived} killed, ${survived} not killed`);
process.exit(survived === 0 && before === after ? 0 : 1);
