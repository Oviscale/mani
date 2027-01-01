#!/usr/bin/env node
// PostToolUse: after an edit under src/, typecheck and run the tests that
// actually cover the edited module.
//
// Why not the whole suite: `npm test` is 10.8s and `npm run typecheck` 2.6s, so
// running both on every edit costs about 13 seconds of every edit. The tests in
// this repo are named by topic rather than mirroring src/ paths, so the covering
// tests are found by looking for the module's own name or its `@/` import path
// inside tests/unit - and a file with no covering test says so, which is a
// useful signal rather than a silent pass.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, basename, extname, relative, sep } from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();

/** True only for a file this hook should react to. */
export function isSourceEdit(filePath) {
  if (!filePath) return false;
  const rel = relative(ROOT, filePath).split(sep).join("/");
  // No separate check for paths outside the repository: `relative()` returns
  // either a `../…` path or a full path on another drive, and neither begins
  // with `src/`, so the test below already refuses them. A mutation run proved
  // the extra guard could be deleted without any test noticing, which made it a
  // comment rather than a control.
  if (!rel.startsWith("src/")) return false;
  return [".ts", ".tsx", ".mts", ".cts"].includes(extname(rel));
}

/**
 * Test files that mention the edited module, by bare name or by its `@/` alias.
 * `readTest` is injected so this can be tested without touching the disk.
 */
export function testsFor(filePath, testFiles, readTest) {
  const rel = relative(ROOT, filePath).split(sep).join("/");
  const stem = basename(rel, extname(rel));
  const alias = "@/" + rel.replace(/^src\//, "").replace(/\.[^.]+$/, "");
  const needles = [alias, `/${stem}`, `"${stem}"`, `'${stem}'`, `${stem}.`];
  return testFiles.filter((t) => {
    const body = readTest(t);
    return needles.some((n) => body.includes(n));
  });
}

function listTests(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listTests(join(dir, e.name))
      : /\.test\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []);
}

function run(cmd, args) {
  try { execFileSync(cmd, args, { cwd: ROOT, stdio: "pipe", encoding: "utf8", shell: process.platform === "win32" }); return null; }
  catch (e) { return `${[e.stdout, e.stderr].filter(Boolean).join("\n").trim().slice(-2500)}`; }
}

async function main() {
  const raw = readFileSync(0, "utf8");
  let payload = {};
  try { payload = JSON.parse(raw); } catch { return; }   // nothing to react to
  const filePath = payload?.tool_input?.file_path;
  if (!isSourceEdit(filePath)) return;

  const tcFailure = run("npx", ["tsc", "--noEmit"]);
  if (tcFailure) {
    console.error(`typecheck failed after editing ${filePath}\n\n${tcFailure}`);
    process.exit(2);
  }

  const tests = testsFor(filePath, listTests(join(ROOT, "tests", "unit")), (t) => readFileSync(t, "utf8"));
  if (tests.length === 0) {
    console.error(`typecheck passed. No test in tests/unit mentions ${basename(filePath)} - this module is unguarded.`);
    process.exit(2);
  }

  const testFailure = run("npx", ["vitest", "run", ...tests]);
  if (testFailure) {
    console.error(`${tests.length} covering test file(s) failed after editing ${filePath}\n\n${testFailure}`);
    process.exit(2);
  }
}

if (process.argv[1] && process.argv[1].endsWith("after-src-edit.mjs")) await main();
