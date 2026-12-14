// The import script and the library apply ONE reference rule.
//
// 14 December 2026, third pass. The second pass unified the accessed date and
// left the rest diverging, which an adversarial review then enumerated: the
// script never checked `url` at all, so it stored `javascript:` and credentialed
// links the library called malformed, and it had no notion of an offline source.
// `checkEntry` now calls `referenceProblem` for title, url, offline attribution
// and date, and keeps only the two checks that are genuinely its own.
//
// The failure MODE stays different on purpose and is asserted as such: the
// script is an import gate and blocks the whole entry, while the library skips
// one reference and keeps rendering the page.

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { referenceProblem } from "@/lib/content/reference-quality";
import type { WikiReference } from "@/lib/graph/shape";

const root = path.resolve(import.meta.dirname, "../..");
const prose = "A lead paragraph that is comfortably longer than the forty character minimum.";

/** Every reference the script and the library must now judge the same way. */
const SHARED: readonly { name: string; ref: Record<string, unknown>; bad: boolean }[] = [
  { name: "clean web", ref: { kind: "web", title: "Fine", url: "https://example.org/a" }, bad: false },
  { name: "clean offline book", ref: { kind: "book", title: "A History", author: "Alan Kidd" }, bad: false },
  { name: "javascript url", ref: { kind: "web", title: "Fine", url: "javascript:alert(1)" }, bad: true },
  { name: "ftp url", ref: { kind: "web", title: "Fine", url: "ftp://example.org/a" }, bad: true },
  { name: "credentialed url", ref: { kind: "web", title: "Fine", url: "https://u:p@example.org/a" }, bad: true },
  { name: "unparseable url", ref: { kind: "web", title: "Fine", url: "not a url" }, bad: true },
  { name: "no url and nothing naming it", ref: { kind: "book", title: "A History" }, bad: true },
  { name: "empty title", ref: { kind: "web", title: "", url: "https://example.org/a" }, bad: true },
  { name: "whitespace title", ref: { kind: "web", title: "   ", url: "https://example.org/a" }, bad: true },
  { name: "zero-width title", ref: { kind: "web", title: "​‌", url: "https://example.org/a" }, bad: true },
  { name: "impossible date", ref: { kind: "web", title: "Fine", url: "https://example.org/a", accessed: "2023-02-30" }, bad: true },
  { name: "far future date", ref: { kind: "web", title: "Fine", url: "https://example.org/a", accessed: "2999-01-01" }, bad: true },
  { name: "empty date", ref: { kind: "web", title: "Fine", url: "https://example.org/a", accessed: "" }, bad: false },
];

describe("the library's verdict", () => {
  it.each(SHARED.map((c) => [c.name, c] as const))("%s", (_n, c) => {
    const problem = referenceProblem(c.ref as WikiReference);
    expect(problem === null).toBe(!c.bad);
  });
});

describe("the script's verdict matches it", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "mani-refagree-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  writeFileSync(
    path.join(dir, "wiki-batch-agree.json"),
    JSON.stringify(SHARED.map((c, i) => ({ slug: `agree-${i}`, summary: prose, references: [c.ref] }))),
  );

  const run = spawnSync(process.execPath, ["scripts/hydrate.ts", "--manifest-dir", dir], {
    cwd: root,
    encoding: "utf8",
    timeout: 60_000,
    env: { ...process.env, DATABASE_URL: "", DATABASE_URL_UNPOOLED: "" },
  });
  const out = run.stdout.split("\n").filter((l) => l.trim().startsWith("{")).map((l) => JSON.parse(l) as Record<string, unknown>);

  it("ran the real entry point", () => {
    expect(run.stderr).toBe("");
    expect(out.filter((l) => l.msg === "plan")).toHaveLength(SHARED.length);
  });

  it.each(SHARED.map((c, i) => [c.name, i, c] as const))("%s", (_n, i, c) => {
    const plan = out.find((l) => l.msg === "plan" && l.slug === `agree-${i}`);
    // The script BLOCKS the entry where the library calls the reference
    // malformed: same verdict on the reference, different consequence by design.
    expect(plan?.refs).toBe(c.bad ? 0 : 1);
    expect((plan?.problems as unknown[]).length > 0).toBe(c.bad);
  });
});
