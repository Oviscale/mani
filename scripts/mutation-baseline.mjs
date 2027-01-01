// A mutation score counts nothing if the pin was already failing.
//
// Found on 1 January 2027: mutate-prune-judged.mjs reported "24 mutants, 24
// killed, 0 not killed" while the pin it was scoring against was red for an
// unrelated reason. Every mutant "killed" because the suite failed whatever the
// source said. None of the four mutation harnesses in this repository checked
// its baseline, so all four could report a perfect score for nothing.
//
// Call this before the first mutation. It runs the pin against the unmodified
// file and exits 1 if that run does not pass.
import { execFileSync } from "node:child_process";

export const NPX = process.platform === "win32" ? "npx.cmd" : "npx";

// The decision, separated from the process so it can be pinned offline against
// recorded vitest output. "1 failed | 2 passed" must read as red: a run that
// mentions passing files is not a run that passed.
export const isGreen = (out) =>
  /Test Files\s+\d+ passed/.test(out) && !/Test Files\s+\d+ failed/.test(out);

export function assertGreenBaseline({ repo, pins, extra = [] }) {
  for (const pin of pins) {
    let out = "";
    try { out = execFileSync(NPX, ["vitest", "run", pin], { cwd: repo, encoding: "utf8", shell: true }); }
    catch (e) { out = `${e.stdout ?? ""}${e.stderr ?? ""}`; }
    if (!isGreen(out)) {
      console.error(`BASELINE RED: ${pin} does not pass before any mutation. Nothing was scored.`);
      console.error(out.split("\n").slice(-25).join("\n"));
      process.exit(1);
    }
    console.log(`baseline green ${pin}`);
  }
  for (const [label, run] of extra) {
    try { run(); console.log(`baseline green ${label}`); }
    catch (e) {
      console.error(`BASELINE RED: ${label} failed before any mutation. Nothing was scored.`);
      console.error(String(e.stdout ?? e.message).split("\n").slice(-15).join("\n"));
      process.exit(1);
    }
  }
}
