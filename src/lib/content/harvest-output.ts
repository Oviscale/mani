// Where a wikilink harvest run puts its two files, and what goes in them.
//
// This lived inline in scripts/harvest-wikilinks.mjs, which fetches a graph and
// Wikipedia over the network and so cannot be unit-tested. Deleting either
// `writeFileSync` therefore survived mutation. The decisions worth pinning —
// both files always written, the dropped file written even when empty, run
// metadata recorded, and a same-day re-run not silently overwriting the last —
// now live here where a test can reach them.

import { mkdirSync, existsSync, writeFileSync } from "node:fs";
import path from "node:path";

export type HarvestRun = {
  /** Directory the two files go in. Created if absent. */
  dir: string;
  /** The UTC date stamp, YYYY-MM-DD. */
  stamp: string;
  proposals: readonly unknown[];
  dropped: readonly unknown[];
  /** How many entries the run covered, and whether --limit cut it short. */
  entries: number;
  limit: number;
};

export type HarvestOutput = { proposalsFile: string; droppedFile: string; suffix: string };

/**
 * The suffix that keeps a second run on the same day from overwriting the
 * first: empty for the first, then `-2`, `-3`. A `--limit 20` run and a full
 * run used to land on the same filename and be indistinguishable.
 */
export function runSuffix(dir: string, stamp: string, exists: (p: string) => boolean = existsSync): string {
  if (!exists(path.join(dir, `proposed-edges-${stamp}.json`))) return "";
  for (let n = 2; n < 1000; n += 1) {
    if (!exists(path.join(dir, `proposed-edges-${stamp}-${n}.json`))) return `-${n}`;
  }
  throw new Error(`more than 999 harvest runs on ${stamp}`);
}

/** The body written to each file: the rows plus what produced them. */
export function harvestBody(rows: readonly unknown[], run: Pick<HarvestRun, "stamp" | "entries" | "limit">): string {
  return `${JSON.stringify({ stamp: run.stamp, entries: run.entries, limit: run.limit || null, count: rows.length, rows }, null, 2)}\n`;
}

/**
 * Write both files and return their paths. The dropped file is written even
 * when empty, so an absent file means the run did not finish rather than that
 * nothing was dropped.
 */
export function writeHarvestOutputs(run: HarvestRun): HarvestOutput {
  mkdirSync(run.dir, { recursive: true });
  const suffix = runSuffix(run.dir, run.stamp);
  const proposalsFile = path.join(run.dir, `proposed-edges-${run.stamp}${suffix}.json`);
  const droppedFile = path.join(run.dir, `dropped-links-${run.stamp}${suffix}.json`);
  writeFileSync(proposalsFile, harvestBody(run.proposals, run), "utf8");
  writeFileSync(droppedFile, harvestBody(run.dropped, run), "utf8");
  return { proposalsFile, droppedFile, suffix };
}
