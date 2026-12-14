// The harvest run's two output files.
//
// Deleting either writeFileSync in scripts/harvest-wikilinks.mjs survived the
// whole suite, because the script fetches over the network and had no test at
// all. The logic now lives in a module this test drives directly.
//
// Three more holes closed 14 Dec 2026, from an adversarial review:
//   - runSuffix checked only the proposals filename, so a surviving
//     dropped-links file from an earlier run could be overwritten;
//   - it stopped at the first free number, so deleting `-2` while `-3` existed
//     handed `-2` to a new run, which then sorted before an older one;
//   - the metadata did not say which graph was read, nor whether the run
//     actually finished.

import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { harvestBody, runSuffix, writeHarvestOutputs } from "@/lib/content/harvest-output";

const dir = mkdtempSync(path.join(os.tmpdir(), "mani-harvest-out-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const GRAPH = "https://mani.oviscale.com/api/graph";
const run = {
  dir,
  stamp: "2026-12-14",
  proposals: [{ src_slug: "a", dst_slug: "b" }],
  dropped: [],
  entries: 7,
  limit: 0,
  graph: GRAPH,
  completed: 7,
  failure: null,
  incomplete: 0,
};
const meta = { stamp: "2026-12-14", entries: 7, limit: 0, graph: GRAPH, completed: 7, failure: null, incomplete: 0 };

/** A fake filesystem for runSuffix, so collision rules are tested without writing. */
function withFiles(names: string[]) {
  const set = new Set(names.map((n) => path.join(dir, n)));
  return (p: string) => set.has(p);
}

describe("writeHarvestOutputs", () => {
  it("writes BOTH files, the dropped one even when empty", () => {
    const out = writeHarvestOutputs(run);
    expect(existsSync(out.proposalsFile)).toBe(true);
    expect(existsSync(out.droppedFile)).toBe(true);
    expect(out.suffix).toBe("");
    const dropped = JSON.parse(readFileSync(out.droppedFile, "utf8")) as { rows: unknown[]; count: number };
    expect(dropped).toMatchObject({ count: 0, rows: [] });
  });

  it("does not overwrite an earlier run on the same day", () => {
    const second = writeHarvestOutputs({ ...run, proposals: [] });
    expect(second.suffix).toBe("-2");
    expect(second.proposalsFile).not.toBe(writeHarvestOutputs({ ...run, proposals: [] }).proposalsFile);
    // The first run's rows are still there.
    expect(JSON.parse(readFileSync(path.join(dir, "proposed-edges-2026-12-14.json"), "utf8")).count).toBe(1);
  });

  it("CONTROL the first run on a fresh day takes the unsuffixed name", () => {
    expect(runSuffix(dir, "2099-01-01")).toBe("");
  });
});

describe("runSuffix takes both filenames into account", () => {
  it("steps past a stamp whose DROPPED file survived but whose proposals file did not", () => {
    // The exact case the old code got wrong: it saw no proposals file and
    // returned "", overwriting the dropped-links file that was still there.
    expect(runSuffix(dir, "2030-01-01", withFiles(["dropped-links-2030-01-01.json"]))).toBe("-2");
  });

  it("steps past a stamp whose PROPOSALS file survived but whose dropped file did not", () => {
    expect(runSuffix(dir, "2030-01-01", withFiles(["proposed-edges-2030-01-01.json"]))).toBe("-2");
  });

  it("takes the highest taken number plus one, not the first gap", () => {
    // `-2` deleted, `-3` still present. The old code handed back `-2`, which
    // overwrote nothing but sorted before a run that happened later.
    const fs = withFiles(["proposed-edges-2030-01-01.json", "dropped-links-2030-01-01-3.json"]);
    expect(runSuffix(dir, "2030-01-01", fs)).toBe("-4");
  });

  it("counts a gap at the base name too", () => {
    expect(runSuffix(dir, "2030-01-01", withFiles(["proposed-edges-2030-01-01-5.json"]))).toBe("-6");
  });

  it("CONTROL an unrelated stamp does not push the suffix along", () => {
    expect(runSuffix(dir, "2030-01-01", withFiles(["proposed-edges-2031-02-02.json"]))).toBe("");
  });

  it("CONTROL an unrelated filename in the directory is ignored", () => {
    expect(runSuffix(dir, "2030-01-01", withFiles(["wiki-batch-24.json", "notes.txt"]))).toBe("");
  });
});

describe("harvestBody metadata", () => {
  it("records what produced the run, so a --limit run is not mistaken for a full one", () => {
    const body = JSON.parse(harvestBody([1, 2], { ...meta, limit: 20 })) as Record<string, unknown>;
    expect(body).toMatchObject({ stamp: "2026-12-14", entries: 7, limit: 20, count: 2 });
    expect(JSON.parse(harvestBody([], meta)).limit).toBeNull();
  });

  it("records WHICH graph was read, so a localhost run is not mistaken for production", () => {
    expect(JSON.parse(harvestBody([], meta)).graph).toBe(GRAPH);
    expect(JSON.parse(harvestBody([], { ...meta, graph: "http://localhost:3000/api/graph" })).graph).toBe(
      "http://localhost:3000/api/graph",
    );
  });

  it("marks a run that stopped early as partial, with the reason", () => {
    const body = JSON.parse(harvestBody([1], { ...meta, completed: 4, failure: "fetch failed" }));
    expect(body.partial).toBe(true);
    expect(body.completed).toBe(4);
    expect(body.entries).toBe(7);
    expect(body.failure).toBe("fetch failed");
  });

  it("marks a short run partial even when it threw nothing", () => {
    expect(JSON.parse(harvestBody([], { ...meta, completed: 4 })).partial).toBe(true);
  });

  it("CONTROL a run that finished is not partial, and an empty dropped list is not a failure", () => {
    const body = JSON.parse(harvestBody([], meta));
    expect(body.partial).toBe(false);
    expect(body.failure).toBeNull();
    expect(body.count).toBe(0);
  });


  it("marks a run partial when an entry's link list was truncated or rate-limited", () => {
    // completed === entries and nothing threw, but one entry was not fully read.
    const body = JSON.parse(harvestBody([], { ...meta, incomplete: 1 }));
    expect(body.partial).toBe(true);
    expect(body.incomplete).toBe(1);
  });

  it("CONTROL a clean full run is not partial", () => {
    const body = JSON.parse(harvestBody([], meta));
    expect(body.partial).toBe(false);
    expect(body.incomplete).toBe(0);
  });

  it("CONTROL the body always ends with a newline", () => {
    expect(harvestBody([], { ...meta, entries: 0, completed: 0 }).endsWith("\n")).toBe(true);
  });
});

describe("runSuffix never throws a finished run away", () => {
  it("falls back to a clock suffix instead of throwing when 999 is taken", () => {
    // The old code threw INSIDE writeHarvestOutputs, after the run had finished
    // and outside any catch, so one stray -999 file destroyed every later run
    // that day. Nothing is lost now.
    const at999 = (p: string) => p.endsWith("-999.json");
    const fixed = () => new Date("2026-12-14T15:04:05.000Z");
    const out = runSuffix(dir, "2026-12-14", at999, fixed);
    expect(out).toBe("-2026-12-14T15-04-05-000Z");
    expect(() => runSuffix(dir, "2026-12-14", at999, fixed)).not.toThrow();
  });

  it("CONTROL the clock is not used while an ordinary number is free", () => {
    expect(runSuffix(dir, "2026-12-14", (p) => p.endsWith("-3.json"))).toBe("-4");
  });
});
