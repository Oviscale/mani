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
  /** Which graph the run read. A localhost run and a production run were
   *  otherwise indistinguishable once written to disk. */
  graph: string;
  /** How many entries were actually harvested before the run stopped. */
  completed: number;
  /** The error that ended the run early, or null when it finished. */
  failure: string | null;
  /** Entries whose link list was truncated or came back on a failed request. */
  incomplete: number;
};

export type HarvestOutput = { proposalsFile: string; droppedFile: string; suffix: string };

/**
 * The suffix that keeps a second run on the same day from overwriting the
 * first: empty for the first, then `-2`, `-3`. A `--limit 20` run and a full
 * run used to land on the same filename and be indistinguishable.
 */
export function runSuffix(
  dir: string,
  stamp: string,
  exists: (p: string) => boolean = existsSync,
  now: () => Date = () => new Date(),
): string {
  // BOTH names are checked, and the search runs to the highest taken suffix
  // rather than stopping at the first gap. Checking only the proposals file let
  // a surviving dropped-links file be overwritten, and stopping at the first gap
  // meant that deleting `-2` while `-3` existed handed `-2` to a new run, which
  // then sorted before a run that came earlier.
  const taken = (n: number) =>
    exists(path.join(dir, `proposed-edges-${stamp}${n === 1 ? "" : `-${n}`}.json`)) ||
    exists(path.join(dir, `dropped-links-${stamp}${n === 1 ? "" : `-${n}`}.json`));
  let highest = 0;
  for (let n = 1; n < 1000; n += 1) if (taken(n)) highest = n;
  if (highest === 0) return "";
  // No throw. The old one fired INSIDE writeHarvestOutputs, after the run had
  // finished and after the only try/catch, so a single stray file ending -999
  // would have destroyed every later run that day rather than merely confusing
  // it. A clock-based suffix cannot collide and cannot lose data.
  if (highest >= 999) return `-${now().toISOString().replace(/[:.]/g, "-")}`;
  return `-${highest + 1}`;
}

/**
 * The body written to each file: the rows plus what produced them.
 *
 * `partial` is the field a reader checks first. A run that died on a fetch still
 * writes its files, so the row count alone cannot distinguish "nothing was
 * dropped" from "the run stopped after four of 270 entries".
 */
export function harvestBody(
  rows: readonly unknown[],
  run: Pick<HarvestRun, "stamp" | "entries" | "limit" | "graph" | "completed" | "failure" | "incomplete">,
): string {
  const body = {
    stamp: run.stamp,
    graph: run.graph,
    entries: run.entries,
    completed: run.completed,
    partial: run.completed < run.entries || run.failure !== null || run.incomplete > 0,
    incomplete: run.incomplete,
    failure: run.failure,
    limit: run.limit > 0 ? run.limit : null,
    count: rows.length,
    rows,
  };
  return `${JSON.stringify(body, null, 2)}\n`;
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
