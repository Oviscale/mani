// Mutation testing for the judge's passage selection. A kill requires the
// control's own FAIL line and its summary line, not merely a non-zero exit, and
// the live file is compared by BYTES before and after.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const P = fileURLToPath(new URL("./judge-window.mjs", import.meta.url));
const DIR = fileURLToPath(new URL(".", import.meta.url));
const original = readFileSync(P);
const text = original.toString("utf8");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const before = sha(original);

const MUTANTS = [
  ["go back to the first 2200 characters", (s) => s.replace("  const words = keyWords(sentence);", "  return text.slice(0, 2200);\n  const words = keyWords(sentence);")],
  ["show only the opening window", (s) => s.replace("  for (const w of rest) {", "  for (const w of []) {")],
  ["drop the opening window", (s) => s.replace("  const picked = [windows[0]];\n  let used = windows[0].slice.length;", "  const picked = [];\n  let used = 0;")],
  ["keep the lowest-scoring windows instead of the highest", (s) => s.replace("sort((a, b) => b.score - a.score || a.i - b.i)", "sort((a, b) => a.score - b.score || a.i - b.i)")],
  ["ignore the budget", (s) => s.replace("    if (used + w.slice.length > budget) continue;\n", "")],
  ["window a short source anyway", (s) => s.replace("  if (text.length <= budget) return text;\n", "")],
  ["treat every word as a stop word", (s) => s.replace(".filter((w) => !STOP.has(w))", ".filter(() => false)")],
  ["require a longer word, losing four-letter facts", (s) => s.replace("[a-z0-9'’-]{3,}", "[a-z0-9'’-]{9,}")],
];

let survived = 0;
for (const [why, apply] of MUTANTS) {
  const mutated = apply(text);
  if (mutated === text) { console.log(`NOT APPLIED  ${why}`); survived++; continue; }
  writeFileSync(P, mutated);
  let out = "";
  try { out = execFileSync(process.execPath, ["control-judge-window.mjs"], { cwd: DIR, encoding: "utf8" }); }
  catch (e) { out = `${e.stdout ?? ""}${e.stderr ?? ""}`; }
  writeFileSync(P, original);
  const finished = /\d+ windowing cases, \d+ failures/.test(out);
  const named = /^FAIL /m.test(out);
  if (finished && named) console.log(`killed       ${why}`);
  else if (!finished) { console.log(`NOT A KILL   ${why} - the control never finished`); survived++; }
  else { console.log(`SURVIVED     ${why}`); survived++; }
}
const after = sha(readFileSync(P));
console.log(`\nlive file sha256 ${before.slice(0,16)} -> ${after.slice(0,16)} ${before === after ? "(restored, byte for byte)" : "(CHANGED)"}`);
console.log(`${MUTANTS.length} mutants, ${MUTANTS.length - survived} killed, ${survived} not killed`);
process.exit(survived === 0 && before === after ? 0 : 1);
