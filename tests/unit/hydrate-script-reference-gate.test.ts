// What scripts/hydrate.ts accepts into the database as a reference.
//
// Two gaps closed on 14 December 2026, both found by adversarial review:
//   - `checkEntry` tested `typeof r.title !== "string"`, so an EMPTY title
//     passed and a reference no reader can identify was stored. It was counted
//     in `malformedCitedRefs` but never blocked.
//   - The script refused `accessed: ""` while the library treated an empty
//     string as absent, so the same reference was storable or not depending on
//     which code looked at it. Empty now means absent in both.
//
// A future `accessed` stays refused in both, which is the half of the mismatch
// that was settled the script's way.

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const prose = "A lead paragraph that is comfortably longer than the forty character minimum.";

function runHydrate(args: string[]) {
  return spawnSync(process.execPath, ["scripts/hydrate.ts", ...args], {
    cwd: root,
    encoding: "utf8",
    timeout: 30_000,
    env: { ...process.env, DATABASE_URL: "", DATABASE_URL_UNPOOLED: "" },
  });
}

function lines(stdout: string): Record<string, unknown>[] {
  return stdout.split("\n").filter((l) => l.trim().startsWith("{")).map((l) => JSON.parse(l) as Record<string, unknown>);
}

describe("scripts/hydrate.ts reference gate", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "mani-refgate-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  writeFileSync(
    path.join(dir, "wiki-batch-refgate.json"),
    JSON.stringify([
      { slug: "refgate-empty-title", summary: prose, references: [{ kind: "web", title: "", url: "https://example.org/a" }] },
      { slug: "refgate-blank-title", summary: prose, references: [{ kind: "web", title: "   ", url: "https://example.org/a" }] },
      { slug: "refgate-empty-accessed", summary: prose, references: [{ kind: "web", title: "Fine", url: "https://example.org/a", accessed: "" }] },
      { slug: "refgate-future-accessed", summary: prose, references: [{ kind: "web", title: "Fine", url: "https://example.org/a", accessed: "2999-01-01" }] },
      { slug: "refgate-clean", summary: prose, references: [{ kind: "web", title: "Fine", url: "https://example.org/a", accessed: "2020-01-01" }] },
    ]),
  );

  const out = lines(runHydrate(["--manifest-dir", dir]).stdout);
  const planFor = (slug: string) => out.find((l) => l.msg === "plan" && l.slug === slug);

  it.each([["refgate-empty-title"], ["refgate-blank-title"]])("blocks a reference with an empty title (%s)", (slug) => {
    const plan = planFor(slug);
    expect(plan?.level).toBe("warn");
    expect(JSON.stringify(plan?.problems)).toContain("title");
    expect(plan?.refs).toBe(0);
  });

  it("treats an empty accessed value as absent and stores the reference", () => {
    const plan = planFor("refgate-empty-accessed");
    expect(plan?.problems).toEqual([]);
    expect(plan?.refs).toBe(1);
  });

  it("CONTROL still refuses a future accessed date", () => {
    const plan = planFor("refgate-future-accessed");
    expect(plan?.level).toBe("warn");
    expect(JSON.stringify(plan?.problems)).toContain("accessed");
    expect(plan?.refs).toBe(0);
  });

  it("CONTROL a clean reference with a real past date is stored without warning", () => {
    expect(planFor("refgate-clean")).toMatchObject({ level: "info", problems: [], refs: 1 });
  });
});
