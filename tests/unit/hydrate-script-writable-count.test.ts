// Three holes an adversarial review found on 14 December 2026, all in the real
// entry point, all surviving the whole suite:
//
//   1. The dry run reported `plan.length - blocked.length`. Deleting the
//      subtraction printed "N of N writable" whatever was blocked, so the figure
//      offered as assurance before an --apply could not fail.
//   2. The `kind` check had no fixture. Deleting it, or adding "blog" to
//      REF_KINDS, changed nothing any test could see.
//   3. The publisher check had no fixture. Deleting it, or accepting an empty
//      publisher, changed nothing any test could see.
//
// The fixture is deliberately MIXED: a corpus where everything passes cannot
// tell a working gate from a deleted one.

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const prose = "A lead paragraph that is comfortably longer than the forty character minimum.";
const goodRef = { kind: "web", title: "A Usable Source", url: "https://example.org/a", publisher: "Example" };

function runDryRun(dir: string) {
  const r = spawnSync(process.execPath, ["scripts/hydrate.ts", "--manifest-dir", dir], {
    cwd: root,
    encoding: "utf8",
    timeout: 30_000,
    env: { ...process.env, DATABASE_URL: "", DATABASE_URL_UNPOOLED: "" },
  });
  const logs = r.stdout.split("\n").filter((l) => l.trim().startsWith("{")).map((l) => JSON.parse(l) as Record<string, unknown>);
  return {
    dry: logs.find((l) => String(l.msg).startsWith("DRY RUN complete")),
    skipWarn: logs.find((l) => l.msg === "entries with problems will be skipped"),
  };
}

function fixture(entries: unknown[]) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "mani-writable-"));
  writeFileSync(path.join(dir, "wiki-batch-writable.json"), JSON.stringify(entries));
  return dir;
}

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
function make(entries: unknown[]) {
  const d = fixture(entries);
  dirs.push(d);
  return d;
}

describe("the dry run's writable figure", () => {
  it("counts only the entries that would actually be written", () => {
    const dir = make([
      { slug: "good-one", summary: prose, references: [goodRef] },
      { slug: "good-two", summary: prose, references: [goodRef] },
      { slug: "bad-short-summary", summary: "too short", references: [goodRef] },
      { slug: "bad-reference", summary: prose, references: [{ kind: "web", title: "", url: "https://example.org/a" }] },
    ]);
    const { dry, skipWarn } = runDryRun(dir);
    // Literals, not a count derived from the fixture: a figure computed the same
    // way the code computes it cannot catch the code being wrong.
    expect(dry?.total).toBe(4);
    expect(dry?.writable).toBe(2);
    expect(skipWarn?.slugs).toEqual(["bad-short-summary", "bad-reference"]);
  });

  it("reports zero writable when every entry is blocked", () => {
    const dir = make([
      { slug: "bad-a", summary: "short", references: [goodRef] },
      { slug: "bad-b", summary: "short", references: [goodRef] },
    ]);
    const { dry } = runDryRun(dir);
    expect(dry?.total).toBe(2);
    expect(dry?.writable).toBe(0);
  });
});

describe("the script's own reference kind check", () => {
  it.each([
    ["blog", "a kind outside the enum"],
    ["Web", "the right word in the wrong case"],
    ["web ", "a trailing space"],
  ])("blocks kind %j (%s)", (kind) => {
    const dir = make([{ slug: "k", summary: prose, references: [{ ...goodRef, kind }] }]);
    const { dry } = runDryRun(dir);
    expect(dry?.writable).toBe(0);
  });

  it.each([["book"], ["web"], ["primary"], ["article"]])("accepts kind %j", (kind) => {
    const dir = make([{ slug: "k", summary: prose, references: [{ ...goodRef, kind }] }]);
    const { dry } = runDryRun(dir);
    expect(dry?.writable).toBe(1);
  });

  it("blocks a reference that is missing kind entirely", () => {
    const dir = make([{ slug: "k", summary: prose, references: [{ title: "T", url: "https://example.org/a" }] }]);
    expect(runDryRun(dir).dry?.writable).toBe(0);
  });
});

describe("the script's own publisher check", () => {
  it.each([
    ["", "an empty string"],
    ["   ", "whitespace only"],
  ])("blocks publisher %j (%s)", (publisher) => {
    const dir = make([{ slug: "p", summary: prose, references: [{ ...goodRef, publisher }] }]);
    expect(runDryRun(dir).dry?.writable).toBe(0);
  });

  it("blocks a non-string publisher", () => {
    const dir = make([{ slug: "p", summary: prose, references: [{ ...goodRef, publisher: 7 }] }]);
    expect(runDryRun(dir).dry?.writable).toBe(0);
  });

  it("allows a reference with no publisher at all, since the column is optional", () => {
    const dir = make([{ slug: "p", summary: prose, references: [{ kind: "web", title: "T", url: "https://example.org/a" }] }]);
    expect(runDryRun(dir).dry?.writable).toBe(1);
  });
});
