// Mutation testing for prune-judged.mjs. A kill is the vitest pin reporting a
// failed file; the live file is hashed before and after and the original is put
// on disk before the first mutation, so a killed run is recoverable.
//
// Seven mutants below are this file's own. Six more were written by
// gemini-3.5-flash on 1 January 2027, asked for silent-failure mutations and told
// which seven not to repeat; they are marked.
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const P = fileURLToPath(new URL("./prune-judged.mjs", import.meta.url));
const SIDECAR = `${P}.pre-mutation`;
const REPO = fileURLToPath(new URL("../../", import.meta.url));
const PIN = "tests/unit/hydrate/prune-judged.test.ts";
const NPX = process.platform === "win32" ? "npx.cmd" : "npx";

const original = readFileSync(P);
const text = original.toString("utf8");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const before = sha(original);
writeFileSync(SIDECAR, original);

const MUTANTS = [
  ["ignore a stale verdict and apply it anyway", (s) => s.replace("  if (v.bodyHash && v.bodyHash !== readHash) {", "  if (false) {")],
  ["let the share guard off by one", (s) => s.replace("refused * MAX_DEN > total * MAX_NUM", "refused * MAX_DEN >= total * MAX_NUM")],
  ["drop the floor guard", (s) => s.replace("  if (lost.length > 0) {", "  if (false) {")],
  ["compare the floors the other way round, so a lost floor never holds", (s) => s.replace("const lost = now.filter((f) => !was.includes(f));", "const lost = was.filter((f) => !now.includes(f));")],
  ["read a five-item sample instead of every refusal", (s) => s.replace("  const all = v.refusedSentences ?? [];", "  const all = (v.refusedSentences ?? []).slice(0, 5);")],
  ["act on a verdict the judge did not finish", (s) => s.replace("  if (silent) {", "  if (false) {")],
  ["look only at the verdict string, not at the rows", (s) => s.replace("|| all.some((r) => r && r.unanswered);", ";")],
  ["keep the hash of the body the judge read", (s) => s.replace("  entry.judgedBodyHash = bodyHash(next);\n", "")],
  ["ship a heading with nothing under it", (s) => s.replace("  lines = dropEmptySections(lines,", "  lines = ((x) => x)(lines, 0 &&")],
  ["accept a refusal that was not actually a refusal", (s) => s.replace(".filter((r) => r && r.ok === false && r.sentence)", ".filter((r) => r && r.sentence)")],
  // gemini-3.5-flash, 1 January 2027:
  ["GEMINI invert the share ratio", (s) => s.replace("refused * MAX_DEN > total * MAX_NUM", "refused * MAX_NUM > total * MAX_DEN")],
  ["GEMINI count the heading as its own section content", (s) => s.replace("    const rest = lines.slice(i + 1);", "    const rest = lines.slice(i);")],
  ["GEMINI split the body on blank lines instead of lines", (s) => s.replace('let lines = entry.body.split("\\n");', 'let lines = entry.body.split("\\n\\n");')],
  ["GEMINI treat indexOf's -1 as a match", (s) => s.replace("const i = lines.findIndex((l) => l.includes(r.sentence));", "const i = lines.findIndex((l) => l.indexOf(r.sentence));")],
  ["GEMINI replace the refused sentence with itself", (s) => s.replace('lines[i].replace(r.sentence, "")', "lines[i].replace(r.sentence, r.sentence)")],
  ["GEMINI write the judged payload instead of the prose", (s) => s.replace("writeFileSync(OUT, JSON.stringify(prose));", "writeFileSync(OUT, JSON.stringify(judged));")],
];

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
if (before === after) rmSync(SIDECAR, { force: true });
console.log(`\nlive file sha256 ${before.slice(0, 16)} -> ${after.slice(0, 16)} ${before === after ? "(restored, byte for byte)" : `(CHANGED - restore from ${SIDECAR})`}`);
console.log(`${MUTANTS.length} mutants, ${MUTANTS.length - survived} killed, ${survived} not killed`);
process.exit(survived === 0 && before === after ? 0 : 1);
