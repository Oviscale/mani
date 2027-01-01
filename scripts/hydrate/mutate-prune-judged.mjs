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
import { assertGreenBaseline } from "./../mutation-baseline.mjs";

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
  // Restated on 1 January 2027: the line this mutant named was replaced by the
  // whole-sentence guard, so as written it no longer applied. A stale mutation
  // scores as a kill it never earned. It now reintroduces the exact defect the
  // guard was added for - a substring match.
  ["GEMINI treat a substring as a match", (s) => s.replace("const i = lines.findIndex((l) => wholeSentenceAt(l, r.sentence) !== -1);", "const i = lines.findIndex((l) => l.includes(r.sentence));")],
  ["GEMINI replace the refused sentence with itself", (s) => s.replace('lines[i].replace(r.sentence, "")', "lines[i].replace(r.sentence, r.sentence)")],
  ["GEMINI write the judged payload instead of the prose", (s) => s.replace("writeFileSync(OUT, JSON.stringify(prose));", "writeFileSync(OUT, JSON.stringify(judged));")],
  // groq (openai/gpt-oss-120b), 1 January 2027, asked for six silent fail-open
  // mutations against the whole-sentence guard:
  ["GROQ loosen the partial finder to OR", (s) => s.replace(
    "&& !lines1(entry.body).some((l) => wholeSentenceAt(l, r.sentence) !== -1));",
    "|| !lines1(entry.body).some((l) => wholeSentenceAt(l, r.sentence) !== -1));")],
  ["GROQ drop the negation on the whole-sentence test", (s) => s.replace(
    "&& !lines1(entry.body).some((l) => wholeSentenceAt(l, r.sentence) !== -1));",
    "&& lines1(entry.body).some((l) => wholeSentenceAt(l, r.sentence) !== -1));")],
  ["GROQ invert the sentinel in the partial finder", (s) => s.replace(
    "&& !lines1(entry.body).some((l) => wholeSentenceAt(l, r.sentence) !== -1));",
    "&& !lines1(entry.body).some((l) => wholeSentenceAt(l, r.sentence) === -1));")],
  ["let a failing verdict with no readable refusals through", (s) => s.replace(
    'if (refused.length === 0 && v.verdict !== "pass") {', "if (false) {")],
  ["read the capped pre-2.4 field as if it were the whole list", (s) => s.replace(
    "  const all = v.refusedSentences ?? [];", "  const all = v.refusedSentences ?? v.refusedExamples ?? [];")],
  ["treat any verdict string as a pass for the empty-list test", (s) => s.replace(
    'if (refused.length === 0 && v.verdict !== "pass") {', 'if (refused.length === 0 && v.verdict === "never") {')],
  // SURVIVES, and is justified as equivalent: wholeSentenceAt returns a number
  // on every path (indexOf's result, or the literal -1), so `!= -1` and
  // `!== -1` cannot differ. No input distinguishes them. Kept in the list so the
  // judgement is visible rather than quietly dropped.
  ["GROQ loose-equal the sentinel instead of strict", (s) => s.replace(
    "&& !lines1(entry.body).some((l) => wholeSentenceAt(l, r.sentence) !== -1));",
    "&& !lines1(entry.body).some((l) => wholeSentenceAt(l, r.sentence) != -1));")],
  ["GROQ require every line to contain the refusal", (s) => s.replace(
    "const partial = refused.find((r) => lines1(entry.body).some((l) => l.includes(r.sentence))",
    "const partial = refused.find((r) => lines1(entry.body).every((l) => l.includes(r.sentence))")],
  ["GROQ misname the field the finder reads", (s) => s.replace(
    "const partial = refused.find((r) => lines1(entry.body).some((l) => l.includes(r.sentence))",
    "const partial = refused.find((r) => lines1(entry.body).some((l) => l.includes(r.sentenc))")],
  // This harness's own, on the boundary arithmetic inside wholeSentenceAt:
  ["stop checking the character after the match", (s) => s.replace(
    "return /\\s/.test(before) && /\\s/.test(after) ? at : -1;",
    "return /\\s/.test(before) ? at : -1;")],
  ["read one character past the end of the line", (s) => s.replace(
    "const after = at + text.length >= line.length ? \" \" : line[at + text.length];",
    "const after = at + text.length > line.length ? \" \" : line[at + text.length];")],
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
if (before === after) rmSync(SIDECAR, { force: true });
console.log(`\nlive file sha256 ${before.slice(0, 16)} -> ${after.slice(0, 16)} ${before === after ? "(restored, byte for byte)" : `(CHANGED - restore from ${SIDECAR})`}`);
console.log(`${MUTANTS.length} mutants, ${MUTANTS.length - survived} killed, ${survived} not killed`);
process.exit(survived === 0 && before === after ? 0 : 1);
