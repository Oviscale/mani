// Ovi build gate. A production build of this app runs the app's own test script first.
// Copied byte-for-byte into each gated app as scripts/ovi-build-gate.cjs. Copies are synced
// by hand; keep them identical to this file.
"use strict";
const { execSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const PHASE_PRODUCTION_BUILD = "phase-production-build";
const STAMP = ".ovi-gate-passed";
// Next loads the config several times per build; one passing run covers those loads.
const REUSE_MS = 10 * 60 * 1000;
const LOCK_MAX_MS = 30 * 60 * 1000;
// Skipped only at the app root: a nested folder with one of these names is source like any other.
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", ".vercel", "test-results"]);

// Every source file as path:size:sha256. Content, not mtime, decides: a same-size edit with a
// restored timestamp still changes the signature. A symlink is recorded but marks the signature
// unverifiable, so a stamp is never reused while one is present.
function sourceSignature(dir, base = dir) {
  const parts = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === STAMP) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(base, full);
    if (entry.isSymbolicLink()) {
      parts.push(rel + ":symlink:" + fs.readlinkSync(full));
    } else if (entry.isDirectory()) {
      if (!(dir === base && SKIP_DIRS.has(entry.name))) parts.push(...sourceSignature(full, base));
    } else {
      const bytes = fs.readFileSync(full);
      parts.push(rel + ":" + bytes.length + ":" + crypto.createHash("sha256").update(bytes).digest("hex"));
    }
  }
  return parts.sort();
}

function stampIsFresh(appDir, stamp) {
  // A build on Vercel or in CI always runs the tests: a stamp uploaded from a laptop proves nothing there.
  if (process.env.VERCEL || process.env.CI) return false;
  if (!fs.existsSync(stamp)) return false;
  const [written, signature] = fs.readFileSync(stamp, "utf8").split("\n", 2);
  const passedAt = Date.parse(written);
  const age = Date.now() - passedAt;
  if (!(age >= 0 && age < REUSE_MS)) return false; // NaN, future-dated or expired
  if (signature.split(";").some((p) => p.includes(":symlink:"))) return false;
  return signature === sourceSignature(appDir).join(";");
}

// The lock lives in the OS temp folder, never in the app: nothing can commit it or check it out.
// It records the token and the PID of the gate run that wrote it.
function lockPathFor(appDir) {
  const key = crypto.createHash("sha256").update(path.resolve(appDir)).digest("hex").slice(0, 32);
  return path.join(os.tmpdir(), "ovi-gate-" + key + ".lock");
}

function pidIsAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

// True only when this process tree is inside a live gate run for this app: the env token matches
// the lock, the lock is recent, and the gate process that wrote it is still running.
function insideOwnTestRun(appDir) {
  const token = process.env.OVI_GATE_IN_TEST;
  if (!token) return false;
  try {
    const lock = lockPathFor(appDir);
    const [lockToken, pidText] = fs.readFileSync(lock, "utf8").split("\n", 2);
    const fresh = Date.now() - fs.statSync(lock).mtimeMs < LOCK_MAX_MS;
    return fresh && lockToken === token && pidIsAlive(Number(pidText));
  } catch {
    return false;
  }
}

function requireGate(appDir, phase) {
  if (phase !== PHASE_PRODUCTION_BUILD) return;
  // The test run may itself build the app; inside our own run the gate stands aside (no recursion).
  if (insideOwnTestRun(appDir)) return;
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
  // Snapshot the code BEFORE the tests run: an edit made during the run must not be stamped as tested.
  const before = sourceSignature(appDir).join(";");
  const token = crypto.randomBytes(16).toString("hex");
  const lock = lockPathFor(appDir);
  fs.writeFileSync(lock, token + "\n" + process.pid + "\n");
  let out = "";
  try {
    out = execSync("npm test", {
      cwd: appDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, OVI_GATE_IN_TEST: token },
    });
  } catch (e) {
    process.stdout.write(String(e.stdout || "") + String(e.stderr || ""));
    throw new Error("ovi-build-gate: tests failed; production build blocked");
  } finally {
    fs.rmSync(lock, { force: true });
  }
  process.stdout.write(out);
  // Exit 0 with no tests run is not a pass: node --test and vitest both do this.
  if (/\b(tests|Tests)\s+(0|no tests)\b|No test files found|ℹ tests 0\b/.test(out)) {
    throw new Error("ovi-build-gate: no tests ran; production build blocked");
  }
  // Stamp only when the code did not change while the tests ran (fail closed: no stamp, tests run again).
  const after = sourceSignature(appDir).join(";");
  if (after === before && !after.includes(":symlink:")) {
    fs.writeFileSync(stamp, new Date().toISOString() + "\n" + after + "\n");
  } else {
    console.log("ovi-build-gate: code changed during the test run or contains a symlink; not stamped");
  }
}

module.exports = { requireGate, lockPathFor, PHASE_PRODUCTION_BUILD };
