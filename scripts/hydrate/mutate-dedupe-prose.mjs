// Mutation testing for dedupe-prose.mjs, which removes a sentence the writer
// said twice. Seven mutants were written by gemini-3.5-flash on 1 January 2027,
// asked for silent mutations against the deduplication loop; three more are this
// harness's own. The live file is copied to disk before the first mutation and
// hashed either side, and nothing is scored unless the pin passes unmutated.
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { assertGreenBaseline } from "./../mutation-baseline.mjs";

const P = fileURLToPath(new URL("./dedupe-prose.mjs", import.meta.url));
const SIDECAR = `${P}.pre-mutation`;
const REPO = fileURLToPath(new URL("../../", import.meta.url));
const PIN = "tests/unit/hydrate/dedupe-prose.test.ts";
const NPX = process.platform === "win32" ? "npx.cmd" : "npx";

const original = readFileSync(P);
const text = original.toString("utf8");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const before = sha(original);
writeFileSync(SIDECAR, original);

const MUTANTS = [
  // gemini-3.5-flash, 1 January 2027:
  ["GEMINI normalise only the first run of whitespace", (s) => s.replace(
    'const key = (s) => s.replace(/\\s+/g, " ").trim().toLowerCase();',
    'const key = (s) => s.replace(/\\s+/, " ").trim().toLowerCase();')],
  ["GEMINI invert the share guard", (s) => s.replace(
    "repeats * MAX_DEN > total * MAX_NUM", "repeats * MAX_DEN < total * MAX_NUM")],
  ["GEMINI skip every entry that has repeats", (s) => s.replace(
    "  if (repeats.length === 0) continue;", "  if (repeats.length !== 0) continue;")],
  // SURVIVES, justified: no body in the corpus has a line beginning with a hash
  // and no space - measured across all 145 written bodies on 1 January 2027, 0
  // such lines - and sentencesOf in validate-prose.mjs treats such a line as a
  // heading upstream anyway, returning it unsplit. The difference the mutant
  // makes is only visible on input this pipeline does not produce, and where it
  // would matter the decision belongs upstream, not here. Not fixed by loosening
  // this script's test, which would diverge from markdown.
  ["GEMINI treat a hash with no space as a heading", (s) => s.replace(
    "    if (/^#{1,6}\\s/.test(lines[i])) continue;", "    if (/^#{1,6}/.test(lines[i])) continue;")],
  ["GEMINI keep the repeat and drop the first occurrence", (s) => s.replace(
    "      if (!kept.has(k)) { kept.add(k); continue; }", "      if (kept.has(k)) { kept.add(k); continue; }")],
  ["GEMINI replace the repeat with itself", (s) => s.replace(
    'lines[i] = lines[i].replace(sentence, "")', "lines[i] = lines[i].replace(sentence, sentence)")],
  ["GEMINI compare the floors the other way round", (s) => s.replace(
    "const lost = now.filter((f) => !was.includes(f));", "const lost = now.filter((f) => was.includes(f));")],
  // This harness's own:
  ["stop lower-casing, so a repeat in different case survives", (s) => s.replace(
    '.trim().toLowerCase();', ".trim();")],
  ["drop the floor guard", (s) => s.replace("  if (lost.length > 0) {", "  if (false) {")],
  ["leave a heading with nothing under it", (s) => s.replace(
    "  lines = dropEmptySections(lines,", "  lines = ((x) => x)(lines, 0 &&")],
];

// Nothing is scored until the pin passes against the unmutated file.
assertGreenBaseline({ repo: REPO, pins: PIN.split(/\s+/).filter(Boolean) });

let survived = 0;
for (const [why, apply] of MUTANTS) {
  const mutated = apply(text);
  if (mutated === text) { console.log(`NOT APPLIED  ${why}`); survived++; continue; }
  writeFileSync(P, mutated);
  let out = "";
  try { out = execFileSync(NPX, ["vitest", "run", PIN], { cwd: REPO, encoding: "utf8", shell: true }); }
  catch (e) { out = `${e.stdout ?? ""}${e.stderr ?? ""}`; }
  writeFileSync(P, original);
  const ran = /Test Files\s+\d+ (passed|failed)/.test(out);
  const failed = /Test Files\s+\d+ failed/.test(out);
  if (ran && failed) console.log(`killed       ${why}`);
  else if (!ran) { console.log(`NOT A KILL   ${why} - the pin never finished`); survived++; }
  else { console.log(`SURVIVED     ${why}`); survived++; }
}

const after = sha(readFileSync(P));
console.log(`\nlive file sha256 ${before.slice(0, 16)} -> ${after.slice(0, 16)}${before === after ? " (restored, byte for byte)" : " CHANGED - THIS RUN IS VOID"}`);
if (before !== after) process.exit(1);
rmSync(SIDECAR, { force: true });
console.log(`${MUTANTS.length} mutants, ${MUTANTS.length - survived} killed, ${survived} not killed`);
