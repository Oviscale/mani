// Mutation testing for the 20,000 character database cap in validate-prose.mjs.
// entities.summary carries a CHECK at that number from migration 005, and a body
// over it cleared every prose gate, cost a judge call, reached a manifest and was
// only then refused. The mutants are
// written by another model, because a mutant written here is the inverse of a
// pin written here. The live file is copied to disk before the first mutation
// and hashed either side, and nothing is scored unless the pin passes unmutated.
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { assertGreenBaseline } from "./../mutation-baseline.mjs";

const P = fileURLToPath(new URL("./validate-prose.mjs", import.meta.url));
const SIDECAR = `${P}.pre-mutation`;
const REPO = fileURLToPath(new URL("../../", import.meta.url));
const PIN = "tests/unit/hydrate/body-length-cap.test.ts";
const NPX = process.platform === "win32" ? "npx.cmd" : "npx";

const original = readFileSync(P);
const text = original.toString("utf8");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const before = sha(original);
writeFileSync(SIDECAR, original);

const MUTANTS = JSON.parse(readFileSync(fileURLToPath(new URL("./mutants-body-length-cap.json", import.meta.url)), "utf8"))
  .map((m) => [`${m.by ? `${m.by.toUpperCase()} ` : ""}${m.why}`, (s) => s.replace(m.find, m.replace)]);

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
