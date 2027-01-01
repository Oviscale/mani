// Mutation testing for judge-items.mjs, the claim selector.
//
// Six mutants were written by mistral (ministral-3b-2512) on 1 January 2027,
// asked for silent fail-open mutations and given the function; four more are
// this harness's own. The live file is copied to disk before the first mutation
// and hashed either side, and nothing is scored unless the pin passes unmutated.
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { assertGreenBaseline } from "./../mutation-baseline.mjs";

const P = fileURLToPath(new URL("./judge-items.mjs", import.meta.url));
const SIDECAR = `${P}.pre-mutation`;
const REPO = fileURLToPath(new URL("../../", import.meta.url));
const PIN = "tests/unit/hydrate/judge-items.test.ts";
const NPX = process.platform === "win32" ? "npx.cmd" : "npx";

const original = readFileSync(P);
const text = original.toString("utf8");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const before = sha(original);
writeFileSync(SIDECAR, original);

const MUTANTS = [
  // mistral (ministral-3b-2512), 1 January 2027:
  ["MISTRAL lower the claim floor to 2", (s) => s.replace("export const MIN_CLAIM = 3;", "export const MIN_CLAIM = 2;")],
  ["MISTRAL skip only single-marker lines", (s) => s.replace("if (markers.length === 0)", "if (markers.length === 1)")],
  ["MISTRAL let a claim of exactly the floor through", (s) => s.replace("if (claim.length < MIN_CLAIM)", "if (claim.length <= MIN_CLAIM)")],
  ["MISTRAL stop refusing an item with no source", (s) => s.replace("if (!source) { skipped.noSource += 1; continue; }", "if (!source) { skipped.noSource += 1; }")],
  ["MISTRAL read the source one index off", (s) => s.replace("entry.sourceText?.[i - 1] ?? \"\"", "entry.sourceText?.[i] ?? \"\"")],
  ["MISTRAL stop counting what was skipped for no source", (s) => s.replace("skipped.noSource += 1;", "skipped.noSource += 0;")],
  // This harness's own:
  ["drop the empty-claim guard altogether", (s) => s.replace("    if (claim.length < MIN_CLAIM) { skipped.noClaim += 1; continue; }\n", "")],
  ["push the raw sentence instead of the stripped claim", (s) => s.replace("items.push({ sentence: claim,", "items.push({ sentence: sentence,")],
  ["stop trimming, so a whitespace-only claim passes the length test", (s) => s.replace('.replace(/\\s{2,}/g, " ").trim();', '.replace(/\\s{2,}/g, " ");')],
  ["stop counting the lines held back for carrying no claim", (s) => s.replace("{ skipped.noClaim += 1; continue; }", "{ continue; }")],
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
