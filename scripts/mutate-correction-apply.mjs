// Mutation testing for the correction write path.
//
// tests/unit/correction-apply.test.ts was written AFTER the code it checks, so it
// had never been observed to fail and nothing was known about whether it could.
// This round is what says so. The first three mutants are the three deletions an
// adversarial review made in turn while all 1256 tests passed - which is recorded
// in applyCorrectionWithClient's own docstring and was the reason the client was
// made injectable in the first place.
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { assertGreenBaseline } from "./mutation-baseline.mjs";

const P = fileURLToPath(new URL("../src/lib/db/correction-repo.ts", import.meta.url));
const SIDECAR = `${P}.pre-mutation`;
const REPO = fileURLToPath(new URL("../", import.meta.url));
const PIN = "tests/unit/correction-apply.test.ts tests/unit/correction-columns.test.ts";
const NPX = process.platform === "win32" ? "npx.cmd" : "npx";

const original = readFileSync(P);
const text = original.toString("utf8");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const before = sha(original);
writeFileSync(SIDECAR, original);

const MUTANTS = [
  // The three the review made.
  ["delete the CLOSE_OLD_EDGES call", (s) => s.replace("  await client.query(CLOSE_OLD_EDGES, [previousId]);\n", "")],
  ["delete the rowCount check on the close", (s) => s.replace("  if (closed.rowCount !== 1) throw new CorrectionError(`entry ${previousId} was closed by someone else`);\n", "")],
  ["delete the rollback", (s) => s.replace('    await client?.query("rollback").catch(() => undefined);\n', "")],
  // The rest of the orchestration.
  ["skip the ledger", (s) => s.replace("  await client.query(LEDGER, [newId, correction.reason, correction.actor]);\n", "")],
  ["repoint the edges the wrong way", (s) => s.replace("client.query(REPOINT_EDGES, [previousId, newId])", "client.query(REPOINT_EDGES, [newId, previousId])")],
  ["insert before closing the old version", (s) => s.replace(
    "  const closed = await client.query(CLOSE_PREV, [previousId]);",
    "  const closed = { rowCount: 1 };\n  await client.query(CLOSE_PREV, [previousId]);")],
  ["commit even when the work threw", (s) => s.replace('    await client?.query("rollback").catch(() => undefined);', '    await client?.query("commit").catch(() => undefined);')],
  // The guards.
  ["accept a correction that changes nothing", (s) => s.replace("  if (real.length === 0) {", "  if (false) {")],
  ["accept a correction with no reason or actor", (s) => s.replace('if (!correction.reason?.trim()) throw new CorrectionError("a correction must record a reason");', "")],
  ["go back to accepting id 0 as the current version", (s) => s.replace("if (!Number.isSafeInteger(previousId) || previousId <= 0) {", "if (!Number.isSafeInteger(previousId)) {")],
  ["go back to accepting id 0 as the replacement", (s) => s.replace("if (!Number.isSafeInteger(newId) || newId <= 0) {", "if (!Number.isSafeInteger(newId)) {")],
  // The teardown.
  ["leak the client", (s) => s.replace("    client?.release?.();\n", "")],
  ["leak the pool", (s) => s.replace("    await pool.end().catch(() => undefined);\n", "")],
];

// Nothing is scored until the pin passes against the unmutated file.
assertGreenBaseline({ repo: REPO, pins: PIN.split(/\s+/).filter(Boolean) });

let survived = 0;
for (const [why, apply] of MUTANTS) {
  const mutated = apply(text);
  if (mutated === text) { console.log(`NOT APPLIED  ${why}`); survived++; continue; }
  writeFileSync(P, mutated);
  let out = "";
  try { out = execFileSync(NPX, ["vitest", "run", ...PIN.split(" ")], { cwd: REPO, encoding: "utf8", shell: true }); }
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
