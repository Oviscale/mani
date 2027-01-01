// The hydration pipeline's control scripts, run by `npm test` so CI fails when
// one of them fails.
//
// Phase 1.1 of MANI-PAUSE-AND-RESET. These controls were written as standalone
// .mjs scripts in a scratch folder, which meant nothing ran them unless someone
// remembered to. They are wrapped here rather than rewritten as vitest suites:
// each one already carries proven control rows - "27 must match, 46 must
// refuse", "8 publish rows, 39 refuse rows" - and rewriting roughly 60 KB of
// them would risk losing rows that are the whole point. The wrapper is honest
// about being a wrapper: a control's own exit code is the verdict.
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";

const HYDRATE = path.join(process.cwd(), "scripts", "hydrate");

// control-judge.mjs calls live models through the gate. Phase 1.5 says no test
// makes a live model call, so it is excluded here by name and must be run by
// hand when a judge prompt changes.
const NEEDS_A_LIVE_MODEL = new Set(["control-judge.mjs"]);

const allControls = readdirSync(HYDRATE).filter((f) => /^control-.*\.mjs$/.test(f)).sort();
const offlineControls = allControls.filter((f) => !NEEDS_A_LIVE_MODEL.has(f));

describe("hydration controls", () => {
  it("finds every control script, so a renamed or deleted one is visible", () => {
    // Pinned as a literal list. A glob alone would quietly cover fewer controls
    // if one were renamed, and the suite would still go green.
    expect(allControls).toEqual([
      "control-depicts.mjs",
      "control-judge-batching.mjs",
      "control-judge-parse.mjs",
      "control-judge-window.mjs",
      "control-judge.mjs",
      "control-licence.mjs",
      "control-subject.mjs",
      "control-validate.mjs",
    ]);
    expect(offlineControls).toHaveLength(7);
  });

  it.each(offlineControls)("%s passes", (control) => {
    try {
      execFileSync(process.execPath, [path.join(HYDRATE, control)], {
        cwd: process.cwd(), stdio: "pipe", encoding: "utf8",
      });
    } catch (e) {
      const err = e as { status?: number; stdout?: string; stderr?: string };
      throw new Error(
        `${control} exited ${err.status}\n\n${[err.stdout, err.stderr].filter(Boolean).join("\n").slice(-3000)}`,
      );
    }
  });
});
