// Mutation testing for the licence gate.
//
// Two things an adversarial review caught in the first version of this harness and
// that are fixed here:
//   - a bare `catch` counted ANY non-zero exit as a kill, so a mutant that broke
//     the parse, or a bad cwd, would have scored as a gate working. A kill now
//     requires the control's own FAIL line AND its summary line;
//   - the hash was taken over the decoded string. It is over the file BYTES now,
//     so a change that survives decoding cannot hide in it.
//
// Most mutants below were written by that reviewer, not by the author of the gate.
// A mutant written by the person who wrote the pin tends to be the inverse of the
// pin, and the first run of this file scored 10 of 10 while 13 of 14 of the
// reviewer's mutants survived.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const P = fileURLToPath(new URL("./find-images.mjs", import.meta.url));
const DIR = fileURLToPath(new URL(".", import.meta.url));
const original = readFileSync(P);
const text = original.toString("utf8");
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const before = sha(original);

const addFree = (entry) => (s) => s.replace('const FREE = new Map([\n', `const FREE = new Map([\n  ${entry},\n`);

const MUTANTS = [
  ["read only the License field, as before the fix", (s) => s.replace("  return FREE.get(canonical(meta.licenceName)) ?? null;\n}", "  return null;\n}")],
  ["let a stated non-free code fall through to the short name", (s) => s.replace("  if (code) return FREE.get(code) ?? null; // a stated code is the answer, whatever it is", "  if (code && FREE.has(code)) return FREE.get(code);")],
  ["stop canonicalising, so a short name never matches", (s) => s.replace('.replace(/\\s+/g, "-")', "")],
  ["drop the CC0 1.0 alias", (s) => s.replace('.replace(/^cc0-1\\.0.*$/, "cc0")', "")],
  // Fable's mutants: every one adds a licence to the single allow-list.
  ["FREE gains the IGO port", addFree('["cc-by-sa-3.0-igo", "CC BY-SA 3.0"]')],
  ["FREE gains a non-commercial share-alike", addFree('["cc-by-nc-sa-2.0", "CC BY-NC-SA 2.0"]')],
  ["FREE gains a no-derivatives licence", addFree('["cc-by-nd-4.0", "CC BY-ND 4.0"]')],
  ["FREE gains Copyrighted free use", addFree('["copyrighted-free-use", "Copyrighted free use"]')],
  ["FREE gains No restrictions", addFree('["no-restrictions", "No restrictions"]')],
  ["FREE gains a versioned GFDL", addFree('["gfdl-1.2", "GFDL 1.2"]')],
  ["FREE gains the Open Government Licence", addFree('["ogl-3.0", "OGL 3.0"]')],
  ["FREE gains a US federal government work", addFree('["pd-usgov", "Public domain"]')],
  ["FREE gains a NASA image", addFree('["pd-usgov-nasa", "Public domain"]')],
  ["FREE gains PD-US", addFree('["pd-us", "Public domain"]')],
  ["FREE gains the US 1923 cutoff", addFree('["pd-1923", "Public domain"]')],
  ["FREE gains generic public domain", addFree('["pd", "Public domain"]')],
  ["FREE gains an expired copyright", addFree('["pd-old-70", "Public domain"]')],
  ["FREE gains a jurisdiction port", addFree('["cc-by-sa-3.0-fr", "CC BY-SA 3.0"]')],
  ["FREE gains bare attribution", addFree('["attribution", "Attribution"]')],
  ["remove .trim(), so padding breaks a free name", (s) => s.replace('String(name ?? "").trim().toLowerCase()', 'String(name ?? "").toLowerCase()')],
];

let survived = 0;
for (const [why, apply] of MUTANTS) {
  const mutated = apply(text);
  if (mutated === text) { console.log(`NOT APPLIED  ${why}`); survived++; continue; }
  writeFileSync(P, mutated);
  let out = "";
  try { out = execFileSync(process.execPath, ["control-licence.mjs"], { cwd: DIR, encoding: "utf8" }); }
  catch (e) { out = `${e.stdout ?? ""}${e.stderr ?? ""}`; }
  writeFileSync(P, original);
  const ranToTheEnd = /\d+ publish rows, \d+ refuse rows, \d+ failures/.test(out);
  const namedAFault = /^FAIL (publish|refuse)/m.test(out);
  if (ranToTheEnd && namedAFault) console.log(`killed       ${why}`);
  else if (!ranToTheEnd) { console.log(`NOT A KILL   ${why} - the control never finished (${out.split("\n").find(Boolean)?.slice(0, 70) ?? "no output"})`); survived++; }
  else { console.log(`SURVIVED     ${why}`); survived++; }
}
const after = sha(readFileSync(P));
console.log(`\nlive file sha256 ${before.slice(0, 16)} -> ${after.slice(0, 16)} ${before === after ? "(restored, byte for byte)" : "(CHANGED - DO NOT TRUST)"}`);
console.log(`${MUTANTS.length} mutants, ${MUTANTS.length - survived} killed, ${survived} not killed`);
process.exit(survived === 0 && before === after ? 0 : 1);
