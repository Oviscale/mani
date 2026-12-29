// scripts/hydrate-text.mjs is the media-safe companion to scripts/hydrate.ts:
// it writes summary, references_json and hydrated_at and never touches media_*,
// for a text-only pass over nodes that already carry a reviewed image.
//
// Until this test it did not share hydrate.ts's reference gate. It kept
// `r && r.title && r.url && REF_KINDS.has(r.kind)` and FILTERED, so a reference
// the gated path refuses was dropped from the written array in silence - the
// plan line reported a lower count and no problem, and `--apply` wrote the
// shorter array with exit code 0. Two consequences, both measured below:
//
//   - A zero-width-space title is truthy, so it passed the filter here while
//     `referenceProblem` calls it "title is empty".
//   - A well-formed OFFLINE reference - a book with an author and no url - was
//     dropped, because the filter demanded a url. That requirement was retired
//     on 14 December 2026 for exactly this reason.
//
// One definition of a source now, in src/lib/content/reference-quality.ts.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const prose = "A lead paragraph that is comfortably longer than the forty character minimum.";

const dir = mkdtempSync(path.join(os.tmpdir(), "mani-textgate-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

// `--manifest-dir` points the real entry point at this fixture, so no file is
// written into the repo's own data/manifests. The flag is dry-run only.
const fixture = path.join(dir, "wiki-batch-99.json");

writeFileSync(
  fixture,
  JSON.stringify([
    { slug: "textgate-clean", summary: prose, references: [{ kind: "web", title: "A real page", url: "https://example.org/a" }] },
    { slug: "textgate-invisible-title", summary: prose, references: [{ kind: "web", title: "\u200b", url: "https://example.org/a" }] },
    { slug: "textgate-offline-book", summary: prose, references: [{ kind: "book", title: "A Manchester History", author: "A Historian" }] },
    { slug: "textgate-future-accessed", summary: prose, references: [{ kind: "web", title: "A real page", url: "https://example.org/a", accessed: "2999-01-01" }] },
  ]),
);

const out = spawnSync(process.execPath, ["scripts/hydrate-text.mjs", "99", "--manifest-dir", dir], {
  cwd: root,
  encoding: "utf8",
  timeout: 30_000,
  env: { ...process.env, DATABASE_URL: "", DATABASE_URL_UNPOOLED: "" },
});
const lines = out.stdout
  .split("\n")
  .filter((l) => l.trim().startsWith("{"))
  .map((l) => JSON.parse(l) as Record<string, unknown>);
const planFor = (slug: string) => lines.find((l) => l.msg === "plan" && l.slug === slug);

describe("scripts/hydrate-text.mjs uses the same reference gate as hydrate.ts", () => {
  it("runs at all and plans every row", () => {
    expect(out.error, String(out.stderr)).toBeUndefined();
    expect(lines.filter((l) => l.msg === "plan")).toHaveLength(4);
  });

  it("CONTROL a well-formed web reference is still accepted", () => {
    expect(planFor("textgate-clean")).toMatchObject({ level: "info", problems: [], refs: 1 });
  });

  it("reports an invisible title instead of silently dropping it", () => {
    const plan = planFor("textgate-invisible-title");
    expect(plan?.level, "an invisible title was dropped without a warning").toBe("warn");
    expect(JSON.stringify(plan?.problems)).toContain("title is empty");
    expect(plan?.refs).toBe(0);
  });

  it("keeps an offline book, which the url requirement used to drop", () => {
    expect(planFor("textgate-offline-book")).toMatchObject({ level: "info", problems: [], refs: 1 });
  });

  it("reports a future accessed date, which the old filter never looked at", () => {
    const plan = planFor("textgate-future-accessed");
    expect(plan?.level).toBe("warn");
    expect(JSON.stringify(plan?.problems)).toContain("accessed");
  });

  it("a row with a bad reference is not writable, so --apply cannot write it", () => {
    // The script exits 1 from a dry run when anything is blocked, which is what
    // stops an operator applying a batch that would write a shorter array.
    expect(out.status).toBe(1);
  });
});

/**
 * The guard that stops a blocked row being written, and the two flag faults an
 * adversarial review found in the first version of this fix.
 *
 * The apply loop carried a bare `if (p.problems.length) continue;`. That is the
 * exact pattern src/lib/content/hydrate-gate.ts was written to replace - its
 * header records that deleting the equivalent line in hydrate.ts "survived the
 * whole suite", because an untested `continue` inside a loop that opens a
 * database cannot be reached by any test. It now calls `selectWritable`, which
 * is a tested function.
 */
describe("scripts/hydrate-text.mjs flag handling and write guard", () => {
  const run = (args: string[]) =>
    spawnSync(process.execPath, ["scripts/hydrate-text.mjs", ...args], {
      cwd: root,
      encoding: "utf8",
      timeout: 30_000,
      env: { ...process.env, DATABASE_URL: "", DATABASE_URL_UNPOOLED: "" },
    });

  it("refuses --manifest-dir together with --apply", () => {
    const r = run(["99", "--manifest-dir", dir, "--apply"]);
    expect(r.status, r.stdout + r.stderr).not.toBe(0);
    expect(r.stderr).toContain("--manifest-dir is dry-run only");
  });

  it("refuses --manifest-dir with no path after it", () => {
    const r = run(["99", "--manifest-dir"]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("--manifest-dir needs a path");
  });

  it("accepts the equals form, which indexOf alone silently ignored", () => {
    // `--manifest-dir=<path>` was parsed by `indexOf("--manifest-dir")`, which
    // does not match it. The script then read the real data/manifests AND
    // allowed --apply, so the flag that is meant to keep a fixture away from the
    // database quietly did the opposite.
    const r = run([`--manifest-dir=${dir}`, "99"]);
    expect(r.stdout, r.stderr).toContain("textgate-clean");
    const withApply = run([`--manifest-dir=${dir}`, "99", "--apply"]);
    expect(withApply.stderr).toContain("--manifest-dir is dry-run only");
  });

  it("reads the batch number from the first POSITIONAL argument, not argv[2]", () => {
    // Found by the equals-form row above. `argv[2]` was the batch number, so
    // `--manifest-dir=/tmp/mani-textgate-F60yK8 99` stripped the non-digits out
    // of the PATH and asked for batch 608, and `--apply 22` asked for batch 00 -
    // a batch file that does not exist, reported as ENOENT rather than as a
    // misread flag.
    const r = run([`--manifest-dir=${dir}`, "99"]);
    expect(r.stdout, r.stderr).toContain("textgate-clean");
    expect(r.stderr).not.toContain("wiki-batch-608");
  });

  it("CONTROL a flag before the number does not become the number", () => {
    // --apply is refused with --manifest-dir, so this uses the flag order that
    // used to misparse and checks the error names a missing env var (the apply
    // path) rather than a batch file assembled out of a flag.
    const r = run(["--apply", "99"]);
    expect(r.stderr).not.toMatch(/wiki-batch-00\.json/);
  });

  it("the write guard is the tested selectWritable, not a bare continue", () => {
    // A literal source match. Importing the script would open a database.
    const src = readFileSync("scripts/hydrate-text.mjs", "utf8");
    expect(src).toContain("selectWritable");
    expect(src, "a bare `continue` on problems is the untestable guard this replaced").not.toMatch(
      /if\s*\(\s*p\.problems\.length\s*\)\s*continue/,
    );
  });

  it("an apply run that skipped a row exits 1, as hydrate.ts does", () => {
    const src = readFileSync("scripts/hydrate-text.mjs", "utf8");
    // hydrate.ts:323 sets exitCode 1 for notFound OR skipped. This script set it
    // for notFound only, so an apply that silently skipped every blocked row
    // reported success.
    expect(src).toMatch(/summary\.skipped\.length/);
    const tail = src.slice(src.indexOf("text hydration applied"));
    expect(tail).toMatch(/skipped\.length[\s\S]*process\.exitCode = 1/);
  });
});
