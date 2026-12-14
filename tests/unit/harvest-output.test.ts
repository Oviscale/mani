// The harvest run's two output files.
//
// Deleting either writeFileSync in scripts/harvest-wikilinks.mjs survived the
// whole suite, because the script fetches over the network and had no test at
// all. The logic now lives in a module this test drives directly.

import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { harvestBody, runSuffix, writeHarvestOutputs } from "@/lib/content/harvest-output";

const dir = mkdtempSync(path.join(os.tmpdir(), "mani-harvest-out-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const run = { dir, stamp: "2026-12-14", proposals: [{ src_slug: "a", dst_slug: "b" }], dropped: [], entries: 7, limit: 0 };

describe("writeHarvestOutputs", () => {
  it("writes BOTH files, the dropped one even when empty", () => {
    const out = writeHarvestOutputs(run);
    expect(existsSync(out.proposalsFile)).toBe(true);
    expect(existsSync(out.droppedFile)).toBe(true);
    expect(out.suffix).toBe("");
    const dropped = JSON.parse(readFileSync(out.droppedFile, "utf8")) as { rows: unknown[]; count: number };
    expect(dropped).toMatchObject({ count: 0, rows: [] });
  });

  it("records what produced the run, so a --limit run is not mistaken for a full one", () => {
    const body = JSON.parse(harvestBody([1, 2], { stamp: "2026-12-14", entries: 7, limit: 20 })) as Record<string, unknown>;
    expect(body).toMatchObject({ stamp: "2026-12-14", entries: 7, limit: 20, count: 2 });
    expect(JSON.parse(harvestBody([], { stamp: "2026-12-14", entries: 7, limit: 0 })).limit).toBeNull();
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

  it("CONTROL the body always ends with a newline", () => {
    expect(harvestBody([], { stamp: "2026-12-14", entries: 0, limit: 0 }).endsWith("\n")).toBe(true);
  });
});
