// Mutation test for judge-batching.mjs, graded by control-judge-batching.mjs.
//
// A kill requires the control to print its own "CONTROL FAIL" line, not merely a
// non-zero exit: a mutant that makes the control CRASH is not evidence the control
// noticed anything, so crashes are a separate state and are counted as neither.
// The hash is over the file's bytes, taken before and after, so a run that leaves
// the live file mutated is itself reported as a failure.
//
// History worth keeping, because it is the reason several of these exist. The
// first pass scored 9 of 12 and all three survivors were in the one class that
// matters; on inspection two crashed before they could mis-group and the third
// changed nothing, so the real failure had never been tested. The second pass left
// one survivor, a key derived from source.length, which the fixtures had separated
// by accident. Both gaps are now rows in the control.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const FILE = "judge-batching.mjs";
const original = readFileSync(FILE);
const hashOf = (b) => createHash("sha256").update(b).digest("hex").slice(0, 16);
const before = hashOf(original);
const text = original.toString("utf8");

const KEY = "if (!labels.has(it.source)) labels.set(it.source, String.fromCharCode(65 + labels.size));";

const mutants = [
  // The label-binding class: a claim pointed at a page it did not cite.
  ["all claims get label A", "labels.get(it.source)", '"A"'],
  ["claims get the first label always", "label: labels.get(it.source)", "label: [...labels.values()][0]"],
  ["claims get the last label always", "label: labels.get(it.source)", "label: [...labels.values()].at(-1)"],
  ["labels keyed on source length", KEY, "if (!labels.has(it.source.length)) labels.set(it.source.length, String.fromCharCode(65 + labels.size));"],
  ["labels keyed on first 10 chars", KEY, "if (!labels.has(it.source.slice(0, 10))) labels.set(it.source.slice(0, 10), String.fromCharCode(65 + labels.size));"],
  ["labels keyed on trimmed source", KEY, "if (!labels.has(it.source.trim())) labels.set(it.source.trim(), String.fromCharCode(65 + labels.size));"],
  ["every source gets the same label", "String.fromCharCode(65 + labels.size)", '"A"'],
  // The dedup itself.
  ["no dedup: one block per claim", "sources: [...labels.entries()]", "sources: items.map((it, i) => [it.source, String.fromCharCode(65 + i)])"],
  ["only the first source block is emitted", "[...labels.entries()].map", "[...labels.entries()].slice(0, 1).map"],
  ["source blocks carry an empty body", "({ label, source })", "({ label, source: \"\" })"],
  // Claims: loss, duplication, order.
  ["drop the last claim", "items.map((it) => ({ sentence", "items.slice(0, -1).map((it) => ({ sentence"],
  ["duplicate every claim", "claims: items.map", "claims: [...items, ...items].map"],
  ["reverse the claim order", "claims: items.map", "claims: [...items].reverse().map"],
  // Packing.
  ["ignore perCall", "chunk(items, perCall)", "[items]"],
  ["perCall off by one", "chunk(items, perCall)", "chunk(items, perCall + 1)"],
  ["drop the last claim of each call", "chunk(items, perCall)", "chunk(items.slice(0, -1), perCall)"],
  ["empty input yields one empty call", "export const batchesFor = (items, perCall) => chunk(items, perCall);", "export const batchesFor = (items, perCall) => items.length === 0 ? [[]] : chunk(items, perCall);"],
];

let killed = 0;
const survivors = [];
const crashed = [];
try {
  for (const [name, from, to] of mutants) {
    if (!text.includes(from)) { survivors.push(`${name} (anchor absent - MUTANT NOT APPLIED)`); console.log(`SURVIVED ${name} (anchor absent)`); continue; }
    writeFileSync(FILE, text.replace(from, to), "utf8");
    let out = "";
    try {
      out = execFileSync(process.execPath, ["control-judge-batching.mjs"], { encoding: "utf8", stdio: "pipe" });
    } catch (e) {
      out = `${e.stdout ?? ""}${e.stderr ?? ""}`;
    }
    if (out.includes("CONTROL FAIL")) { killed += 1; console.log(`killed   ${name}`); }
    else if (!out.includes("CONTROL PASS")) { crashed.push(name); console.log(`CRASHED  ${name} (the control threw; this grades nothing)`); }
    else { survivors.push(name); console.log(`SURVIVED ${name}`); }
  }
} finally {
  writeFileSync(FILE, original);
}

const after = hashOf(readFileSync(FILE));
console.log(`\n${mutants.length} mutants, ${killed} killed, ${survivors.length} survived, ${crashed.length} crashed`);
for (const s of survivors) console.log(`  SURVIVOR ${s}`);
for (const c of crashed) console.log(`  CRASHED  ${c}`);
console.log(`file sha ${before} -> ${after} ${before === after ? "(restored)" : "(NOT RESTORED - DEFECT)"}`);
process.exit(survivors.length === 0 && before === after ? 0 : 1);
