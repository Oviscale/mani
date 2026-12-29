// Ovi build gate. A production build of this app runs the app's own test script first.
// Copied byte-for-byte into each gated app as scripts/ovi-build-gate.cjs. Copies are synced
// by hand; keep them identical to this file.
// KNOWN LIMITS (documented 16 Dec 2026; reviewed by Fable and council, not closed):
//  - Env vars, a tsconfig reached through "extends", and installed node_modules contents are not signed.
//    The lockfile stands in for installed packages.
//  - Transitive pnpm workspace packages (linked only inside another package's node_modules) are not signed.
//  - Monorepos with no "workspaces" key and no pnpm-workspace.yaml (for example lerna) are not detected.
//  - A relative import from outside the app, with no link, is not signed.
//  - Any file change during the test run (including a revert) stops the stamp from being written.
//  - Gate-run locks live in the OS temp folder and are checked by token, PID and age only.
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
    if (entry.name === STAMP && dir === base) continue;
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

// The nearest ancestor package.json that declares npm workspaces, or null for a standalone app.
function workspaceRootOf(appDir) {
  let dir = path.dirname(path.resolve(appDir));
  for (;;) {
    if (fs.existsSync(path.join(dir, "pnpm-workspace.yaml"))) return dir;
    const pj = path.join(dir, "package.json");
    if (fs.existsSync(pj)) {
      try {
        if (JSON.parse(fs.readFileSync(pj, "utf8")).workspaces) return dir;
      } catch {
        // an unreadable package.json cannot declare workspaces; keep looking upward
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

// Files a workspace install hands the build from outside the app: the root manifest and lockfiles.
const ROOT_FILES = ["package.json", "package-lock.json", "npm-shrinkwrap.json", "yarn.lock", ".yarnrc.yml", "pnpm-lock.yaml", "pnpm-workspace.yaml", "bun.lock", "bun.lockb", ".npmrc"];

function hashFile(file) {
  const bytes = fs.readFileSync(file);
  return bytes.length + ":" + crypto.createHash("sha256").update(bytes).digest("hex");
}

// Top-level dependencies that are links (workspace packages) whose target lies outside the app.
// The target is signed in full, so an edit to a linked package forces a rerun.
function linkedTargets(appDir) {
  const found = [];
  const roots = [path.join(appDir, "node_modules")];
  const root = workspaceRootOf(appDir);
  if (root) roots.push(path.join(root, "node_modules"));
  for (const nodeModules of roots) {
    if (!fs.existsSync(nodeModules)) continue;
    for (const entry of fs.readdirSync(nodeModules, { withFileTypes: true })) {
      const names = entry.name.startsWith("@")
        ? fs.readdirSync(path.join(nodeModules, entry.name)).map((n) => entry.name + "/" + n)
        : [entry.name];
      for (const name of names) {
        const full = path.join(nodeModules, name);
        if (!fs.lstatSync(full).isSymbolicLink()) continue;
        const target = fs.realpathSync(full);
        const rel = path.relative(path.resolve(appDir), target);
        if (rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))) continue; // inside the app already
        found.push({ name, target });
      }
    }
  }
  return found;
}

// Everything the build reads that sourceSignature(appDir) cannot see: the workspace root's
// manifest and lockfiles, and the source of any linked workspace package.
// Not covered: the installed contents of hoisted node_modules; the lockfile is the proxy for those.
function gateSignature(appDir) {
  const parts = sourceSignature(appDir);
  const root = workspaceRootOf(appDir);
  if (root) {
    for (const name of ROOT_FILES) {
      const file = path.join(root, name);
      if (fs.existsSync(file)) parts.push("root:" + name + ":" + hashFile(file));
    }
  }
  for (const { name, target } of linkedTargets(appDir)) {
    for (const p of sourceSignature(target)) parts.push("link:" + name + ":" + p);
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
  return signature === gateSignature(appDir).join(";");
}

// The lock lives in the OS temp folder, never in the app: nothing can commit it or check it out.
// It records the token and the PID of the gate run that wrote it.
function lockPathFor(appDir) {
  const key = crypto.createHash("sha256").update(path.resolve(appDir)).digest("hex").slice(0, 32);
  return path.join(os.tmpdir(), "ovi-gate-" + key + ".lock");
}

function pidIsAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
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
    const age = Date.now() - fs.statSync(lock).mtimeMs;
    const owner = Number(pidText);
    // The PID must be the gate run that spawned this process, not any live process.
    return age >= 0 && fresh && lockToken === token && String(owner) === process.env.OVI_GATE_PID && pidIsAlive(owner);
  } catch {
    return false;
  }
}

// True if any file under the app (or a workspace root manifest/lockfile) was modified at or after `since`.
// A file edited and reverted during the run leaves the signature unchanged, so the timestamp catches it.
function changedSince(dir, since, base = dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === STAMP && dir === base) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (dir === base && SKIP_DIRS.has(entry.name)) continue;
      if (changedSince(full, since, base)) return true;
    } else if (fs.lstatSync(full).mtimeMs >= since) {
      return true;
    }
  }
  if (dir === base) {
    // Linked workspace packages are signed by gateSignature, so an edit to one must also block the stamp.
    for (const { target } of linkedTargets(base)) {
      if (changedSince(target, since, target)) return true;
    }
  }
  const root = dir === base ? workspaceRootOf(dir) : null;
  if (root) {
    for (const name of ROOT_FILES) {
      const file = path.join(root, name);
      if (fs.existsSync(file) && fs.lstatSync(file).mtimeMs >= since) return true;
    }
  }
  return false;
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
  const before = gateSignature(appDir).join(";");
  const runStart = Date.now();
  const token = crypto.randomBytes(16).toString("hex");
  const lock = lockPathFor(appDir);
  fs.writeFileSync(lock, token + "\n" + process.pid + "\n");
  let out = "";
  try {
    out = execSync("npm test", {
      cwd: appDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, OVI_GATE_IN_TEST: token, OVI_GATE_PID: String(process.pid) },
    });
  } catch (e) {
    process.stdout.write(String(e.stdout || "") + String(e.stderr || ""));
    throw new Error("ovi-build-gate: tests failed; production build blocked");
  } finally {
    fs.rmSync(lock, { force: true });
  }
  // The tally only, not the body. Echoing the whole passing run put every
  // test file's captured console output into the Vercel build log, including
  // scripts/hydrate.ts logging at level "error" on a path its own tests
  // exercise on purpose. Every deployment therefore showed errors while being
  // Ready. The zero-test guard below still reads the full output, and a failing
  // run above still prints everything. Falls back to the full output if no
  // tally line matches, so this can never print nothing.
  const tally = out
    .split("\n")
    .filter((l) => /Test Files|Tests\s+\d|No test files found|Duration/.test(l))
    .join("\n");
  process.stdout.write((tally === "" ? out : tally) + "\n");
  // Exit 0 with no tests run is not a pass: node --test and vitest both do this.
  if (/\b(tests|Tests)\s+(0|no tests)\b|No test files found|ℹ tests 0\b/.test(out)) {
    throw new Error("ovi-build-gate: no tests ran; production build blocked");
  }
  // Stamp only when the code did not change while the tests ran (fail closed: no stamp, tests run again).
  const after = gateSignature(appDir).join(";");
  const touched = changedSince(appDir, runStart);
  if (after === before && !touched && !after.includes(":symlink:")) {
    fs.writeFileSync(stamp, new Date().toISOString() + "\n" + after + "\n");
  } else {
    console.log("ovi-build-gate: code changed during the test run or contains a symlink; not stamped");
  }
}

module.exports = { requireGate, lockPathFor, PHASE_PRODUCTION_BUILD };
