// Mutation round for scripts/hydrate/resume-set.mjs.
//
// The mutants were written by groq (openai/gpt-oss-120b) on 1 January 2027, not
// by the author of the tests, and the prompt stated the behaviour to break
// WITHOUT naming any operator - no "delete the guard", no "flip the comparison".
// A commissioned round whose prompt lists the operators is not independent: it
// returns the mutations the author already had in mind.
//
// Three rules this harness exists to obey, from ~/.claude/rules/deterministic-testing.md:
//
//   1. Copy every file to a sidecar ON DISK before the first mutation. A harness
//      that restores on normal exit restores nothing when the process is killed.
//      On 1 January 2027 a run stopped with Stop-Process left a deleted guard in
//      a live roster file.
//   2. Refuse to start if a sidecar already exists - that means a previous run
//      died and the "original" on disk may already be a mutant.
//   3. Hash every live file before and after, and call the run void if a hash
//      moved.
//
//   node scripts/mutate-resume-set.mjs
import { readFileSync, writeFileSync, existsSync, copyFileSync, unlinkSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";

const ROOT = process.cwd();
const TARGET = path.join(ROOT, "scripts", "hydrate", "resume-set.mjs");
const SIDECAR = `${TARGET}.original`;
const TEST = path.join("tests", "unit", "hydrate", "resume-set.test.ts");
const MUTANTS = path.join(
  process.env.TEMP ?? "/tmp", "claude", "s", "406325644197", "scratchpad", "mut", "mutants.json",
);

const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 16);

if (existsSync(SIDECAR)) {
  console.error(`REFUSING: ${SIDECAR} already exists.`);
  console.error("  A previous run did not finish, so the file on disk may be a mutant.");
  console.error("  Restore it by hand, compare it against the sidecar, then delete the sidecar.");
  process.exit(1);
}

const runSuite = () => {
  try {
    execFileSync("npx", ["vitest", "run", TEST], { cwd: ROOT, stdio: "pipe", shell: true });
    return true;
  } catch { return false; }
};

// A mutation score measured against a red baseline is not a score.
process.stdout.write("baseline ... ");
if (!runSuite()) {
  console.error("RED. The suite fails before any mutation; nothing can be scored.");
  process.exit(1);
}
console.log("green");

const before = sha(TARGET);
console.log(`live file sha256 ${before}`);
copyFileSync(TARGET, SIDECAR);
const original = readFileSync(TARGET, "utf8");

const mutants = JSON.parse(readFileSync(MUTANTS, "utf8"));
let killed = 0;
const survivors = [];

try {
  for (const [i, m] of mutants.entries()) {
    const hits = original.split(m.find).length - 1;
    if (hits !== 1) {
      survivors.push({ ...m, note: `find string appears ${hits} times, not once - NOT APPLIED` });
      console.log(`${i + 1}/${mutants.length} ${m.name}: SKIPPED (find matches ${hits}x)`);
      continue;
    }
    writeFileSync(TARGET, original.replace(m.find, m.replace));
    const survived = runSuite();
    if (survived) { survivors.push(m); console.log(`${i + 1}/${mutants.length} ${m.name}: SURVIVED`); }
    else { killed += 1; console.log(`${i + 1}/${mutants.length} ${m.name}: killed`); }
  }
} finally {
  writeFileSync(TARGET, original);
}

const after = sha(TARGET);
console.log(`\nlive file sha256 ${before} -> ${after} (${before === after ? "restored, byte for byte" : "VOID - THE FILE MOVED"})`);
if (before !== after) process.exit(1);
unlinkSync(SIDECAR);

console.log(`${mutants.length} mutants, ${killed} killed, ${survivors.length} not killed`);
for (const s of survivors) console.log(`  SURVIVOR ${s.name}: ${s.find} -> ${s.replace}${s.note ? ` (${s.note})` : ""}`);
