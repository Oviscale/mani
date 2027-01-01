// Mutation testing for judge-parse.mjs. A kill is the vitest pin OR the .mjs
// control reporting a failure; the live file is hashed before and after and the
// original goes to disk before the first mutation.
//
// Seven mutants are this file's own. Five more were written by ministral-3b on
// 1 January 2027, asked for silent-failure mutations and told which six not to
// repeat; two of those five are no-ops and are marked EQUIVALENT with the reason.
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { assertGreenBaseline } from "./../mutation-baseline.mjs";

const P = fileURLToPath(new URL("./judge-parse.mjs", import.meta.url));
const SIDECAR = `${P}.pre-mutation`;
const DIR = fileURLToPath(new URL(".", import.meta.url));
const REPO = fileURLToPath(new URL("../../", import.meta.url));
const PIN = "tests/unit/hydrate/judge-parse.test.ts";
const NPX = process.platform === "win32" ? "npx.cmd" : "npx";

const original = readFileSync(P);
const text = original.toString("utf8");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const before = sha(original);
writeFileSync(SIDECAR, original);

const MUTANTS = [
  ["let the reason eat the next line again", (s) => s.replace("[ \\t-]*(.*)$", "[\\s-]*(.*)$")],
  ["never ask again", (s) => s.replace("attempts < attemptsAllowed", "attempts < 1")],
  ["stop marking an unanswered item", (s) => s.replace("...(line ? {} : { unanswered: true }),", "")],
  ['call an unanswered entry "fail" instead of "incomplete"', (s) => s.replace('? "incomplete"', '? "fail"')],
  ["ask the whole batch again instead of the missing items", (s) => s.replace("await askFor(pending.map((x) => x.it));", "await askFor(batch);")],
  ["read a missing answer as a pass", (s) => s.replace("ok: line?.ok ?? false,", "ok: line?.ok ?? true,")],
  ["report the missing positions off by one", (s) => s.replace("if (!line) missing.push(i + 1);", "if (!line) missing.push(i);")],
  // ministral-3b, 1 January 2027:
  ["MISTRAL seed the pending list with nulls", (s) => s.replace("    const still = [];", "    const still = Array(batch.length).fill(null);")],
  ["MISTRAL seed every verdict as a refusal", (s) => s.replace("const final = new Array(batch.length).fill(null);", 'const final = Array(batch.length).fill({ ok: false, why: "" });')],
  ["MISTRAL approve an item that was never answered", (s) => s.replace("    ok: false,\n    why: UNANSWERED,", "    ok: true,\n    why: UNANSWERED,")],
  // EQUIVALENT, justified: parseAnswer returns `new Map(...)`, which is always a
  // truthy object, so `|| new Map()` can never be reached.
  ["MISTRAL EQUIVALENT guard parseAnswer against a falsy return", (s) => s.replace("const lines = parseAnswer(text);", "const lines = parseAnswer(text) || new Map();")],
  // EQUIVALENT, justified: verdicts comes from batch.map over the same list that
  // is being iterated, so verdicts[i] exists for every i in range.
  ["MISTRAL EQUIVALENT default a verdict that cannot be missing", (s) => s.replace("      const v = verdicts[i];", '      const v = verdicts[i] ?? { ok: true, why: "" };')],
];

// Nothing is scored until the pin passes against the unmutated file.
assertGreenBaseline({ repo: REPO, pins: PIN.split(/\s+/).filter(Boolean) });

let survived = 0;
for (const [why, apply] of MUTANTS) {
  const mutated = apply(text);
  if (mutated === text) { console.log(`NOT APPLIED  ${why}`); survived++; continue; }
  writeFileSync(P, mutated);
  let pin = "";
  try { pin = execFileSync(NPX, ["vitest", "run", PIN], { cwd: REPO, encoding: "utf8", shell: true }); }
  catch (e) { pin = `${e.stdout ?? ""}${e.stderr ?? ""}`; }
  let ctl = "";
  try { ctl = execFileSync(process.execPath, ["control-judge-parse.mjs"], { cwd: DIR, encoding: "utf8" }); }
  catch (e) { ctl = `${e.stdout ?? ""}${e.stderr ?? ""}`; }
  writeFileSync(P, original);
  const pinRan = /Test Files\s+\d+ (passed|failed)/.test(pin);
  const pinFailed = /Test Files\s+\d+ failed/.test(pin);
  const ctlRan = /\d+ cases, \d+ failure\(s\)/.test(ctl);
  const ctlFailed = /^FAIL /m.test(ctl);
  if ((pinRan && pinFailed) || (ctlRan && ctlFailed)) {
    console.log(`killed       ${why}  (${pinFailed && ctlFailed ? "both" : pinFailed ? "pin" : "control"})`);
  } else if (!pinRan || !ctlRan) {
    console.log(`NOT A KILL   ${why} - a gate never finished`); survived++;
  } else if (why.includes("EQUIVALENT")) {
    console.log(`equivalent   ${why}`);
  } else { console.log(`SURVIVED     ${why}`); survived++; }
}

const after = sha(readFileSync(P));
if (before === after) rmSync(SIDECAR, { force: true });
const equivalents = MUTANTS.filter(([w]) => w.includes("EQUIVALENT")).length;
console.log(`\nlive file sha256 ${before.slice(0, 16)} -> ${after.slice(0, 16)} ${before === after ? "(restored, byte for byte)" : `(CHANGED - restore from ${SIDECAR})`}`);
console.log(`${MUTANTS.length} mutants, ${MUTANTS.length - survived - equivalents} killed, `
  + `${equivalents} equivalent (justified in the list), ${survived} not killed`);
process.exit(survived === 0 && before === after ? 0 : 1);
