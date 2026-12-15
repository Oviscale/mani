// Ovi build gate. A production build of this app runs the app's own test script first.
// Copied byte-for-byte into each gated app as scripts/ovi-build-gate.cjs. Copies are synced
// by hand; keep them identical to this file.
"use strict";
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const PHASE_PRODUCTION_BUILD = "phase-production-build";
const STAMP = ".ovi-gate-passed";
// Next loads the config several times per build; one passing run covers those loads.
const REUSE_MS = 10 * 60 * 1000;
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", ".vercel", "test-results"]);

// Every source file as path:size:mtime. Deleting or adding a file changes this too.
function sourceSignature(dir, base = dir) {
  const parts = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === STAMP) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) parts.push(...sourceSignature(full, base));
    } else {
      const st = fs.statSync(full);
      parts.push(path.relative(base, full) + ":" + st.size + ":" + st.mtimeMs);
    }
  }
  return parts.sort();
}

function stampIsFresh(appDir, stamp) {
  // A build on Vercel always runs the tests: a stamp uploaded from a laptop proves nothing there.
  if (process.env.VERCEL || process.env.CI) return false;
  if (!fs.existsSync(stamp)) return false;
  const [written, signature] = fs.readFileSync(stamp, "utf8").split("\n", 2);
  const passedAt = Date.parse(written);
  return Date.now() - passedAt < REUSE_MS && signature === sourceSignature(appDir).join(";");
}

function requireGate(appDir, phase) {
  if (phase !== PHASE_PRODUCTION_BUILD) return;
  // The test run may itself build the app; inside it the gate stands aside (no recursion).
  if (process.env.OVI_GATE_IN_TEST === "1") return;
  const stamp = path.join(appDir, STAMP);
  if (stampIsFresh(appDir, stamp)) {
    console.log("ovi-build-gate: tests passed moments ago on this code; reusing that result");
    return;
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(appDir, "package.json"), "utf8"));
  const test = pkg.scripts && pkg.scripts.test;
  if (typeof test !== "string" || !test.trim()) {
    throw new Error("ovi-build-gate: no test script in package.json; production build blocked");
  }
  console.log(`ovi-build-gate: running "${test}" before the production build`);
  let out = "";
  try {
    out = execSync("npm test", {
      cwd: appDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, OVI_GATE_IN_TEST: "1" },
    });
  } catch (e) {
    process.stdout.write(String(e.stdout || "") + String(e.stderr || ""));
    throw new Error("ovi-build-gate: tests failed; production build blocked");
  }
  process.stdout.write(out);
  // Exit 0 with no tests run is not a pass: node --test and vitest both do this.
  if (/\b(tests|Tests)\s+(0|no tests)\b|No test files found|ℹ tests 0\b/.test(out)) {
    throw new Error("ovi-build-gate: no tests ran; production build blocked");
  }
  fs.writeFileSync(stamp, new Date().toISOString() + "\n" + sourceSignature(appDir).join(";") + "\n");
}

module.exports = { requireGate, PHASE_PRODUCTION_BUILD };
