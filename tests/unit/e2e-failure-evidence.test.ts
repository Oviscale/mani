import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * CI's "Keep the failure evidence" step uploads `test-results/` and
 * `playwright-report/`. Measured at f45ddbc: the config declared
 * `reporter: [["list"]]` and the workflow passed `--reporter=list`, so the HTML
 * report directory was never written, and `use` set neither `trace` nor
 * `screenshot`, so a failed case left nothing behind either. The step was green
 * and uploaded an empty artifact - a red CI run named a failing assertion and
 * nothing else.
 *
 * actions/upload-artifact does not fail on a path that produced no files, so
 * nothing in CI could ever have reported this. The invariant has to be checked
 * here: every directory the workflow promises to keep must be one the test run
 * actually produces.
 */
const config = readFileSync("playwright.config.ts", "utf8");
const ci = readFileSync(".github/workflows/ci.yml", "utf8");

describe("a failed sweep leaves evidence the workflow can upload", () => {
  it("the workflow still uploads both evidence directories", () => {
    const step = ci.slice(ci.indexOf("Keep the failure evidence"));
    expect(step).toContain("test-results/");
    expect(step).toContain("playwright-report/");
  });

  it("an HTML reporter is configured, so playwright-report/ exists to upload", () => {
    // A literal source match, not an import: importing the config and reading
    // the value back would pass on whatever the config happened to say.
    expect(config).toMatch(/\["html",\s*\{\s*open:\s*"never"\s*\}\]/);
  });

  it("the reporter the workflow passes on the command line keeps the HTML one", () => {
    // `--reporter` REPLACES the config's reporter list; it does not add to it. So
    // the sweep may pass the flag only if the value it passes still includes
    // html. An earlier version of this row matched `--reporter=list` alone,
    // which `--reporter=dot`, `--reporter=line`, `--reporter=github`,
    // `--reporter list` and `--reporter=list,github` all pass while dropping the
    // HTML report just the same.
    const sweep = /npx playwright test[^\n]*/.exec(ci)?.[0] ?? "";
    expect(sweep, "the sweep command was not found in ci.yml").not.toBe("");
    const reporterFlag = /--reporter[=\s]+(\S+)/.exec(sweep)?.[1];
    if (reporterFlag !== undefined) {
      expect(reporterFlag.split(","), `--reporter=${reporterFlag} drops the HTML report`).toContain("html");
    }
  });

  it("CONTROL that rule rejects every reporter spelling that drops the HTML report", () => {
    // The row above is a conditional, so it would pass on a command with no flag
    // at all whatever the rule said. This runs the SAME rule over the spellings
    // that must be rejected and the ones that must be accepted.
    const verdict = (cmd: string) => {
      const flag = /--reporter[=\s]+(\S+)/.exec(cmd)?.[1];
      return flag === undefined || flag.split(",").includes("html");
    };
    for (const bad of ["x --reporter=list", "x --reporter=dot", "x --reporter=line", "x --reporter=github", "x --reporter list", "x --reporter=list,github"]) {
      expect(verdict(bad), bad).toBe(false);
    }
    for (const good of ["npx playwright test", "x --reporter=html", "x --reporter=list,html"]) {
      expect(verdict(good), good).toBe(true);
    }
  });

  it("a failing case retains a trace and a screenshot, so test-results/ is not empty", () => {
    expect(config).toMatch(/trace:\s*"retain-on-failure"/);
    expect(config).toMatch(/screenshot:\s*"only-on-failure"/);
  });

  it("CONTROL the retired reporter form is gone from the live config", () => {
    // This used to assert three regexes against a hand-written copy of the old
    // config - two literals compared with each other, which cannot fail for any
    // reason connected to this repository. It reads the live file instead: the
    // list-only reporter must no longer be there.
    expect(config).not.toMatch(/reporter:\s*\[\s*\[\s*"list"\s*\]\s*\]/);
    expect(config).toMatch(/reporter:\s*\[/);
  });

  // This asserts a property of the REPOSITORY, and the production build has no
  // repository: Vercel's source upload carries neither .git nor .gitignore, so the
  // control threw ENOENT and the build gate blocked every production deploy from
  // 863f427 onwards. The skip is conditioned on .git rather than on .gitignore,
  // which is the whole point - in a checkout .git exists, so DELETING .gitignore
  // still turns this red instead of quietly skipping it. The mutation below proves
  // that, and a blanket `if (!existsSync(".gitignore")) return` would not.
  const inCheckout = existsSync(".git");
  it.skipIf(!inCheckout)("CONTROL playwright-report/ is ignored, so the report is never committed", () => {
    expect(readFileSync(".gitignore", "utf8")).toMatch(/^playwright-report\/$/m);
  });

  it("CONTROL the skip above is scoped to a checkout, not to the file it reads", () => {
    // If this ever reads existsSync(".gitignore"), the control disappears the
    // moment the thing it guards goes missing.
    const src = readFileSync("tests/unit/e2e-failure-evidence.test.ts", "utf8");
    expect(src).toContain('const inCheckout = existsSync(".git");');
    expect(src).toMatch(/it\.skipIf\(!inCheckout\)/);
    expect(src).not.toMatch(/skipIf\([^)]*gitignore/);
  });
});
