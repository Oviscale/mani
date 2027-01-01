// No unit test may call a live model.
//
// Phase 1.5 of MANI-PAUSE-AND-RESET. A suite that calls models is not a suite:
// it is slow, it is rate-limited, and it fails for reasons that have nothing to
// do with the code. Worse, it had already happened here - a control written for
// the prompt-size cap called the local Ollama routes at exactly their cap, which
// loaded a model and generated against a 9,000-character prompt, and hung a
// mutation run for nine minutes before anyone noticed.
//
// The model boundary is tested by replay instead: recorded judge verdicts as
// fixtures, as in golden-planted-falsehood.test.ts.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const UNIT = path.join(process.cwd(), "tests", "unit");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : /\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

// This file is the detector, so its own source necessarily spells out every
// pattern it searches for - in the LIVE_CALL table and in the positive-control
// samples below, both of which are string literals inside expect() and call
// nothing. It is excluded by name rather than by loosening a pattern, which is
// what the first run tempted me to do.
const SELF = path.join(UNIT, "hydrate", "suite-is-offline.test.ts");
const testFiles = walk(UNIT).filter((f) => f !== SELF);

// Ways a test could reach a model: the gate's CLI, a Doppler-wrapped command, or
// an outbound request to a provider host. Loopback is not included - a test may
// legitimately talk to a local service in an integration suite.
const LIVE_CALL = [
  { name: "the LLM gate CLI", re: /sandbox-llm-gate|call\.mjs/ },
  { name: "a doppler-wrapped command", re: /doppler run/ },
  { name: "a provider host", re: /https:\/\/(api|generativelanguage|openrouter|integrate)\./ },
];

describe("the unit suite is offline", () => {
  it("finds test files, so an empty sweep cannot pass", () => {
    expect(testFiles.length).toBeGreaterThanOrEqual(80);
    // The exclusion is one file and no more.
    expect(walk(UNIT).length - testFiles.length).toBe(1);
  });

  it.each(testFiles.map((f) => path.relative(process.cwd(), f)))("%s makes no live model call", (rel) => {
    // Comments stripped: these files explain the failure modes they guard
    // against, and those explanations name the very things being searched for.
    const src = readFileSync(path.join(process.cwd(), rel), "utf8")
      .split("\n")
      .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*"))
      .join("\n");
    for (const { name, re } of LIVE_CALL) {
      expect(src, `${rel} references ${name}`).not.toMatch(re);
    }
  });

  it("the one control that does call models is excluded from the suite by name", () => {
    const wrapper = readFileSync(path.join(UNIT, "hydrate", "controls.test.ts"), "utf8");
    expect(wrapper).toMatch(/NEEDS_A_LIVE_MODEL = new Set\(\["control-judge\.mjs"\]\)/);
    const control = readFileSync(path.join(process.cwd(), "scripts", "hydrate", "control-judge.mjs"), "utf8");
    expect(control, "control-judge.mjs no longer calls a model, so the exclusion is stale")
      .toMatch(/sandbox-llm-gate|call\.mjs/);
  });

  it("CONTROL - the detectors match what they are looking for", () => {
    // Positive control. Without it, a typo in any pattern would make every row
    // above pass regardless of what the tests contained.
    const samples = [
      'execFileSync("node", ["C:/…/sandbox-llm-gate/scripts/call.mjs"]);',
      'execFileSync("doppler run --project x -- node y");',
      'await fetch("https://api.groq.com/openai/v1/chat/completions");',
    ];
    expect(samples).toHaveLength(LIVE_CALL.length);
    samples.forEach((sample, i) => expect(sample).toMatch(LIVE_CALL[i]!.re));
    expect('await fetch("http://127.0.0.1:11434/api/tags");')
      .not.toMatch(LIVE_CALL[2]!.re);
  });
});
