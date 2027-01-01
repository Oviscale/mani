// Runner for title-overrides.mjs: reads a worklist, applies the reviewed
// overrides from data/hydrate/title-overrides.json, writes the worklist back and
// prints the slugs to re-fetch. Kept apart from the module so importing the pure
// function in a test never touches the filesystem.
//
//   node scripts/hydrate/apply-title-overrides-run.mjs <worklist.json> [--apply]
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyTitleOverrides } from "./title-overrides.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const FILE = process.argv[2];
if (!FILE) throw new Error("usage: apply-title-overrides-run.mjs <worklist.json> [--apply]");
const apply = process.argv.includes("--apply");

const { overrides } = JSON.parse(readFileSync(path.join(here, "..", "..", "data", "hydrate", "title-overrides.json"), "utf8"));
const file = JSON.parse(readFileSync(FILE, "utf8"));
const rows = Array.isArray(file) ? file : file.rows;
const result = applyTitleOverrides(rows, overrides);

if (apply) {
  writeFileSync(FILE, JSON.stringify(Array.isArray(file) ? result.worklist : { ...file, rows: result.worklist }, null, 1));
}
console.log(JSON.stringify({
  applied: result.applied.length, missing: result.missing, unchanged: result.unchanged,
  refused: result.refused, slugs: result.applied.map((a) => a.slug).join(","), apply,
}, null, 1));
