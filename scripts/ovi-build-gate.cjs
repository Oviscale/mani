// Ovi build gate. A production build of this app runs the app's own test script first.
// Copied byte-for-byte into each gated app as scripts/ovi-build-gate.cjs. The audit test
// (test_ovi_build_gate.py) compares every copy against this file.
"use strict";
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const PHASE_PRODUCTION_BUILD = "phase-production-build";
const STAMP = ".ovi-gate-passed";
// Next loads the config several times per build; one passing run covers those loads.
const REUSE_MS = 10 * 60 * 1000;

function requireGate(appDir, phase) {
  if (phase !== PHASE_PRODUCTION_BUILD) return;
  // The test run may itself build the app; inside it the gate stands aside (no recursion).
  if (process.env.OVI_GATE_IN_TEST === "1") return;
  const stamp = path.join(appDir, STAMP);
  if (fs.existsSync(stamp) && Date.now() - fs.statSync(stamp).mtimeMs < REUSE_MS) {
    console.log("ovi-build-gate: tests passed moments ago in this build; reusing that result");
    return;
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(appDir, "package.json"), "utf8"));
  const test = pkg.scripts && pkg.scripts.test;
  if (typeof test !== "string" || !test.trim()) {
    throw new Error("ovi-build-gate: no test script in package.json; production build blocked");
  }
  console.log(`ovi-build-gate: running "${test}" before the production build`);
  try {
    execSync("npm test", {
      cwd: appDir,
      stdio: "inherit",
      env: { ...process.env, OVI_GATE_IN_TEST: "1" },
    });
  } catch (e) {
    throw new Error("ovi-build-gate: tests failed; production build blocked");
  }
  fs.writeFileSync(stamp, new Date().toISOString() + "\n");
}

module.exports = { requireGate, PHASE_PRODUCTION_BUILD };
