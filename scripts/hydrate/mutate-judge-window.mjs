// Mutation testing for the judge's passage selection. A kill requires the
// control's own FAIL line and its summary line, not merely a non-zero exit, and
// the live file is compared by BYTES before and after.
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { assertGreenBaseline } from "./../mutation-baseline.mjs";

const P = fileURLToPath(new URL("./judge-window.mjs", import.meta.url));
const DIR = fileURLToPath(new URL(".", import.meta.url));
const REPO = fileURLToPath(new URL("../../", import.meta.url));
const PIN = "tests/unit/hydrate/judge-window-passage.test.ts";
const NPX = process.platform === "win32" ? "npx.cmd" : "npx";
const original = readFileSync(P);
const text = original.toString("utf8");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const before = sha(original);

// The original goes to disk BEFORE the first mutation, not only into memory. A
// run killed mid-mutation restores nothing from a variable: on 1 January 2027 a
// Stop-Process left a deleted guard in a live roster file that way.
const SIDECAR = fileURLToPath(new URL("./judge-window.mjs.pre-mutation", import.meta.url));
writeFileSync(SIDECAR, original);

const MUTANTS = [
  ["go back to the first 2200 characters", (s) => s.replace("  const words = keyWords(sentence);", "  return text.slice(0, 2200);\n  const words = keyWords(sentence);")],
  ["show only the opening window", (s) => s.replace("  for (const w of rest) {", "  for (const w of []) {")],
  ["drop the opening window", (s) => s.replace("  const picked = [windows[0]];\n  let used = windows[0].slice.length;", "  const picked = [];\n  let used = 0;")],
  ["keep the lowest-scoring windows instead of the highest", (s) => s.replace("sort((a, b) => b.score - a.score || a.i - b.i)", "sort((a, b) => a.score - b.score || a.i - b.i)")],
  ["ignore the budget", (s) => s.replace("    if (used + w.slice.length > budget) continue;\n", "")],
  ["window a short source anyway", (s) => s.replace("  if (text.length <= budget) return text;\n", "")],
  ["treat every word as a stop word", (s) => s.replace(".filter((w) => !STOP.has(w))", ".filter(() => false)")],
  ["require a longer word, losing four-letter facts", (s) => s.replace("[a-z0-9'’-]{3,}", "[a-z0-9'’-]{9,}")],
  // The stop words added for calibration row 0. Reverting them is the mutation
  // that matters for that fix, and the .mjs control alone cannot see it: its
  // sources are synthetic, so no function word is over-counted in them.
  ["stop counting 'where' and 'through' as stop words", (s) => s.replace('+ "where when what how why though', '+ "HWHERE HWHEN what how why though')],
  // Written by groq (openai/gpt-oss-120b) on 1 January 2027, asked for six
  // silent-failure mutations excluding the eight above. Two of its six restated
  // "drop the opening window" and are left out; these four are new.
  ["halve the window, so a fact loses its context", (s) => s.replace("const WINDOW = 1200;", "const WINDOW = 600;")],
  // EQUIVALENT, justified: the default window is 1200 and floor(1200/2) ===
  // ceil(1200/2) === 600, so this mutation changes the source and not the
  // behaviour. Kept so the equivalence is recorded, not rediscovered.
  ["EQUIVALENT step by the ceiling (floor(1200/2) === ceil(1200/2))", (s) => s.replace("Math.floor(window / 2)", "Math.ceil(window / 2)")],
  ["score case-sensitively, so proper nouns never match", (s) => s.replace("const low = slice.toLowerCase();", "const low = slice;")],
  // EQUIVALENT, justified: the list is sorted by score descending, so every
  // window after the first zero-score one also scores zero. `continue` skips
  // them and `break` stops at them; either way none is added.
  ["EQUIVALENT keep scanning past the zero-score windows (all remaining score zero)", (s) => s.replace("if (w.score === 0) break;", "if (w.score === 0) continue;")],
];

// Nothing is scored until the pin passes against the unmutated file.
assertGreenBaseline({ repo: REPO, pins: PIN.split(/\s+/).filter(Boolean) });

let survived = 0;
for (const [why, apply] of MUTANTS) {
  const mutated = apply(text);
  if (mutated === text) { console.log(`NOT APPLIED  ${why}`); survived++; continue; }
  writeFileSync(P, mutated);
  let out = "";
  try { out = execFileSync(process.execPath, ["control-judge-window.mjs"], { cwd: DIR, encoding: "utf8" }); }
  catch (e) { out = `${e.stdout ?? ""}${e.stderr ?? ""}`; }
  // The vitest pin drives the real 29,314 character article. The .mjs control's
  // sources are synthetic, so a mutation that only shows up against real prose -
  // the stop-word revert - is invisible to it.
  let vout = "";
  try { vout = execFileSync(NPX, ["vitest", "run", PIN], { cwd: REPO, encoding: "utf8", shell: true }); }
  catch (e) { vout = `${e.stdout ?? ""}${e.stderr ?? ""}`; }
  writeFileSync(P, original);
  const finished = /\d+ windowing cases, \d+ failures/.test(out);
  const named = /^FAIL /m.test(out);
  const pinRan = /Test Files\s+\d+ (passed|failed)/.test(vout);
  const pinFailed = /Test Files\s+\d+ failed/.test(vout);
  if ((finished && named) || (pinRan && pinFailed)) {
    const by = finished && named ? (pinFailed ? "both" : "control") : "pin";
    console.log(`killed       ${why}  (${by})`);
  } else if (!finished || !pinRan) {
    console.log(`NOT A KILL   ${why} - a gate never finished`); survived++;
  } else if (why.startsWith("EQUIVALENT ")) {
    console.log(`equivalent   ${why}`);
  } else { console.log(`SURVIVED     ${why}`); survived++; }
}
const after = sha(readFileSync(P));
// The sidecar is only insurance for a run that is killed; a clean run removes it.
if (before === after) rmSync(SIDECAR, { force: true });
console.log(`\nlive file sha256 ${before.slice(0,16)} -> ${after.slice(0,16)} ${before === after ? "(restored, byte for byte)" : "(CHANGED)"}`);
const equivalents = MUTANTS.filter(([why]) => why.startsWith("EQUIVALENT ")).length;
console.log(`${MUTANTS.length} mutants, ${MUTANTS.length - survived - equivalents} killed, `
  + `${equivalents} equivalent (justified in the list), ${survived} not killed`);
process.exit(survived === 0 && before === after ? 0 : 1);
