// The publish chain runs validate and judge TWICE, and the second pass is not
// belt-and-braces. build-manifests.mjs compares the judge file's own bodyHash,
// and the report's, against the body it is about to publish. Pruning rewrites
// the body, so after a prune both hashes refer to text that no longer exists and
// every pruned entry is dropped without a word. A chain that skips either re-run
// publishes nothing and looks like it worked.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const chain = readFileSync(path.join("scripts", "hydrate", "publish-chain.ps1"), "utf8").replace(/\r/g, "");
const ran = chain
  .split("\n")
  .filter((l) => !l.trimStart().startsWith("#"))
  .join("\n");
const steps = [...ran.matchAll(/scripts\/hydrate\/([a-z-]+)\.mjs/g)].map((m) => m[1]);

describe("the publish chain", () => {
  it("runs the stages in the order the pipeline needs", () => {
    expect(steps).toEqual([
      "dedupe-prose", "fix-citations", "validate-prose", "judge-prose",
      "prune-judged", "validate-prose", "judge-prose", "build-manifests",
    ]);
  });

  it("validates and judges again AFTER pruning, not only before", () => {
    const prune = steps.indexOf("prune-judged");
    expect(steps.slice(prune).filter((s) => s === "validate-prose")).toHaveLength(1);
    expect(steps.slice(prune).filter((s) => s === "judge-prose")).toHaveLength(1);
  });

  // The manifest must be built from the PRUNED body and from the report and
  // verdict taken against that same pruned body, or the hash check drops it.
  it("hands build-manifests the pruned body with its own report and verdict", () => {
    const line = ran.split("\n").find((l) => l.includes("build-manifests.mjs")) ?? "";
    const tail = ran.slice(ran.indexOf("build-manifests.mjs"));
    expect(line + tail).toContain("-pruned.json");
    expect(tail).toContain("-report2.json");
    expect(tail).toContain("-rejudged.json");
    expect(tail).toContain("--judge");
  });

  it("stops on a failed stage rather than carrying on", () => {
    expect(ran).toContain('$ErrorActionPreference = "Stop"');
    expect((ran.match(/if \(\$LASTEXITCODE -ne 0\) \{ throw/g) ?? []).length).toBeGreaterThanOrEqual(6);
  });
});
