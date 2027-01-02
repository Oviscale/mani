// The publish chain runs validate and judge TWICE, and the second pass is not
// belt-and-braces. build-manifests.mjs compares the judge file's own bodyHash,
// and the report's, against the body it is about to publish. Pruning rewrites
// the body, so after a prune both hashes refer to text that no longer exists and
// every pruned entry is dropped without a word. A chain that skips either re-run
// publishes nothing and looks like it worked.
//
// It also prunes TWICE, for two different refusals, and that is the defect this
// file was extended to catch. prune-judged.mjs acts on the judge's refusals; the
// grounding, citation and banned-phrase refusals are a separate list, and only
// prune-unsupported.mjs removes those. Measured on 1 January 2027 against the
// 24-body web batch: after four rounds of prune-judged the manifest held 0
// entries, and every one was held on `ungrounded` or `uncitedSentences` counts
// that prune-judged does not read. One run of prune-unsupported removed 127
// sentences and took the batch from 0 publishable to 16. A chain with only one
// of the two prunes is the chain that published nothing.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const chain = readFileSync(path.join("scripts", "hydrate", "publish-chain.ps1"), "utf8").replace(/\r/g, "");
const ran = chain
  .split("\n")
  .filter((l) => !l.trimStart().startsWith("#"))
  .join("\n");
const steps = [...ran.matchAll(/scripts\/hydrate\/([a-z-]+)\.mjs/g)].map((m) => m[1] ?? "");

describe("the publish chain", () => {
  it("runs the stages in the order the pipeline needs", () => {
    expect(steps).toEqual([
      "dedupe-prose", "fix-citations", "validate-prose", "judge-prose",
      "prune-judged", "prune-unsupported", "validate-prose", "judge-prose", "build-manifests",
    ]);
  });

  it("prunes the lexical refusals as well as the judge's", () => {
    expect(steps).toContain("prune-unsupported");
    // Both prunes run before the re-validate, so one report and one verdict
    // cover the body that is finally published.
    const lexical = steps.indexOf("prune-unsupported");
    expect(lexical).toBeGreaterThan(steps.indexOf("prune-judged"));
    expect(steps.slice(lexical).filter((s) => s === "validate-prose")).toHaveLength(1);
  });

  // The second prune must read what the first one wrote. Chained the other way
  // round, the lexical prune would work on the unpruned body and its output
  // would silently put the judge's refusals back.
  it("feeds the judge-pruned body into the lexical prune", () => {
    // A stage's arguments run past its own line: PowerShell continues with a
    // backtick, so the file the judge prune WRITES sits on the line below it.
    // The block is the invocation up to its exit-code guard.
    const block = (name: string) => {
      const at = ran.indexOf(`${name}.mjs`);
      const end = ran.indexOf("if ($LASTEXITCODE", at);
      return ran.slice(at, end === -1 ? undefined : end);
    };
    expect(block("prune-judged")).toContain("-judgepruned.json");
    expect(block("prune-unsupported")).toContain("-judgepruned.json");
    expect(block("prune-unsupported")).toContain("-pruned.json");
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

  // judge-prose.mjs removes the entry's OWN writer from the provider list, so a
  // reviewer is never the tool that produced the work. With one provider pinned
  // that subtraction can empty the list: an entry written by the pinned provider
  // has nothing left to judge it and the call fails with "no provider tried".
  // Pinning xai alone also forced the slowest route - measured 1 January 2027 at
  // about 3 minutes an entry against about a second for groq - which is what made
  // the judge the throughput bottleneck for the whole corpus.
  it("gives the judge more than one provider, so the producer can be dropped", () => {
    const lists = [...ran.matchAll(/--providers\s+([a-z0-9,]+)/g)].map((m) => m[1] ?? "");
    expect(lists.length).toBeGreaterThan(0);
    for (const list of lists) {
      expect(list.split(",").filter(Boolean).length).toBeGreaterThanOrEqual(2);
    }
  });

  it("stops on a failed stage rather than carrying on", () => {
    expect(ran).toContain('$ErrorActionPreference = "Stop"');
    expect((ran.match(/if \(\$LASTEXITCODE -ne 0\) \{ throw/g) ?? []).length).toBeGreaterThanOrEqual(7);
  });
});
