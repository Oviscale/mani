// Layer 3 of docs/design/HYDRATION-PLAN-GROKIPEDIA-PARITY.md: read the internal
// links inside the wiki pages Mani entries already cite, keep those whose target
// is ALREADY a Mani entity, and write them out as edge PROPOSALS.
//
// It writes a file. It never writes to the database: every proposal carries the
// page it was read from and a confidence below 1.0, and a human decides.
//
// Entities come from the public read-only graph API, so this runs with no
// credentials at all.
//
//   node scripts/harvest-wikilinks.mjs --limit 20
//   node scripts/harvest-wikilinks.mjs --graph https://mani.oviscale.com/api/graph
//
// Output: data/manifests/proposed-edges-<YYYY-MM-DD>.json

import path from "node:path";
import { fileURLToPath } from "node:url";
import { proposeEdgeReport } from "../src/lib/content/link-harvest.ts";
import { writeHarvestOutputs } from "../src/lib/content/harvest-output.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(here, "../data/manifests");
const DEFAULT_GRAPH = "https://mani.oviscale.com/api/graph";
const WIKI_API = "https://en.wikipedia.org/w/api.php";
const USER_AGENT = "ManiLinkHarvest/1.0 (knowledge-graph link review; contact via the repository)";

function log(obj) {
  console.log(JSON.stringify(obj));
}

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
}

/** The Wikipedia article title inside a URL, or null if it is not an en.wikipedia article. */
function wikiTitleFromUrl(value) {
  try {
    const url = new URL(value);
    if (url.hostname !== "en.wikipedia.org") return null;
    const match = /^\/wiki\/(.+)$/.exec(url.pathname);
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

/**
 * A failure talking to Wikipedia, as opposed to a bug in this script.
 *
 * The catch in main() used to swallow everything, so a TypeError in
 * proposeEdgeReport became a `failure` string and the run exited 0. Only this
 * class is caught; a programming error still kills the run, loudly.
 */
class HarvestFetchError extends Error {}

/** Every internal link on one article, following continuation. One request per second. */
async function fetchLinks(title) {
  const links = [];
  let cont = null;
  for (let page = 0; page < 20; page += 1) {
    const params = new URLSearchParams({
      action: "query",
      format: "json",
      prop: "links",
      titles: title,
      pllimit: "max",
      plnamespace: "0",
      origin: "*",
    });
    if (cont) params.set("plcontinue", cont);
    let res;
    try {
      res = await fetch(`${WIKI_API}?${params.toString()}`, { headers: { "User-Agent": USER_AGENT } });
    } catch (e) {
      throw new HarvestFetchError(`fetch failed for ${title}: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (!res.ok) {
      // Returning what we have is right - a rate limit should not lose the run -
      // but the entry is NOT complete, and `partial` must say so.
      log({ level: "warn", msg: "wiki request failed", title, status: res.status });
      return { links, complete: false };
    }
    let body;
    try {
      body = await res.json();
    } catch (e) {
      throw new HarvestFetchError(`non-JSON reply for ${title}: ${e instanceof Error ? e.message : String(e)}`);
    }
    for (const p of Object.values(body?.query?.pages ?? {})) {
      for (const l of p?.links ?? []) if (l?.title) links.push(l.title);
    }
    cont = body?.continue?.plcontinue ?? null;
    if (!cont) return { links, complete: true };
    await new Promise((r) => setTimeout(r, 1000));
  }
  // Twenty pages exhausted with more to come: truncated, not complete.
  log({ level: "warn", msg: "link list truncated at the page cap", title, links: links.length });
  return { links, complete: false };
}

async function main() {
  const graphUrl = arg("--graph", DEFAULT_GRAPH);
  const limit = Number(arg("--limit", "0")) || 0;

  const res = await fetch(graphUrl, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) {
    log({ level: "error", msg: "graph API unreadable", url: graphUrl, status: res.status });
    process.exit(1);
  }
  const graph = await res.json();
  const nodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
  const entities = nodes
    .filter((n) => n && typeof n.slug === "string" && typeof n.label === "string")
    // The type lets a disambiguated link such as "Victoria (queen)" be checked
    // against what the target entity actually is before an edge is proposed.
    .map((n) => ({ id: Number(n.id), slug: n.slug, label: n.label, type: typeof n.type === "string" ? n.type : null }));
  log({ level: "info", msg: "graph loaded", url: graphUrl, entities: entities.length });

  // Only entries whose cited source is an en.wikipedia article can be harvested.
  const harvestable = entities
    .map((e) => {
      const node = nodes.find((n) => n.slug === e.slug);
      const title = wikiTitleFromUrl(node?.sourceUrl ?? node?.source ?? "");
      return title ? { ...e, title } : null;
    })
    .filter(Boolean);
  log({ level: "info", msg: "harvestable entries", count: harvestable.length });

  const targets = limit > 0 ? harvestable.slice(0, limit) : harvestable;
  const proposals = [];
  // Candidates whose target exists but whose disambiguator the vocabulary could
  // not place. The vocabulary is fail-closed by design, so these are recorded
  // rather than guessed at: the next word added to it is added on evidence.
  const dropped = [];
  const existing = new Set();
  for (const edge of graph?.edges ?? []) {
    const src = entities.find((e) => e.id === Number(edge?.src))?.slug;
    const dst = entities.find((e) => e.id === Number(edge?.dst))?.slug;
    if (src && dst) {
      existing.add(`${src}|${dst}`);
      existing.add(`${dst}|${src}`);
    }
  }

  // Every row is held in memory until the end, so a thrown fetch or a non-JSON
  // response used to lose the whole run: both files went unwritten and the work
  // already done was discarded. The loop is wrapped so the files are always
  // written, with `completed` and `failure` recording how far it got.
  let completed = 0;
  let incomplete = 0;
  let failure = null;
  try {
  for (const entry of targets) {
    const { links, complete } = await fetchLinks(entry.title);
    if (!complete) incomplete += 1;
    const page = `https://en.wikipedia.org/wiki/${encodeURIComponent(entry.title)}`;
    const report = proposeEdgeReport(entry.slug, links, entities, page);
    const fresh = report.edges.filter((e) => !existing.has(`${e.src_slug}|${e.dst_slug}`));
    for (const e of fresh) existing.add(`${e.src_slug}|${e.dst_slug}`);
    proposals.push(...fresh);
    for (const d of report.dropped) {
      dropped.push({ from_slug: entry.slug, ...d });
      log({
        level: "warn",
        msg: "link dropped: the disambiguator is not in the vocabulary for this entity type",
        slug: entry.slug,
        link: d.link,
        disambiguator: d.disambiguator,
        target: d.slug,
        targetType: d.type,
      });
    }
    log({ level: "info", msg: "harvested", slug: entry.slug, links: links.length, proposed: fresh.length, dropped: report.dropped.length });
    completed += 1;
    await new Promise((r) => setTimeout(r, 1000));
  }
  } catch (e) {
    // ONLY a network failure is survivable. Anything else is a bug in this
    // script, and swallowing it would report a dead run as a successful one.
    if (!(e instanceof HarvestFetchError)) throw e;
    failure = e.message;
    log({ level: "error", msg: "harvest stopped early; writing what was collected", completed, of: targets.length, error: failure });
  }

  const stamp = new Date().toISOString().slice(0, 10);
  // The writes are inside their own guard. The earlier try/catch covered only
  // the fetch loop, so a failure in runSuffix, mkdirSync or either write still
  // discarded everything the run had collected.
  try {
  // Both files, their names, their run metadata and the same-day collision rule
  // live in a unit-tested module: this script fetches over the network and so
  // cannot be tested itself, and deleting a writeFileSync here once survived
  // the whole suite.
  const { proposalsFile, droppedFile, suffix } = writeHarvestOutputs({
    dir: OUT_DIR,
    stamp,
    proposals,
    dropped,
    entries: targets.length,
    limit,
    graph: graphUrl,
    completed,
    failure,
    incomplete,
  });
  log({
    level: "info",
    msg: "proposals written - NOT applied; each needs review before it becomes an edge",
    file: proposalsFile,
    proposals: proposals.length,
    entries: targets.length,
    sameDayRun: suffix || "first",
  });
  log({
    level: dropped.length ? "warn" : "info",
    msg: "links dropped on disambiguator grounds - review before adding any word to the vocabulary",
    file: droppedFile,
    dropped: dropped.length,
  });
  } catch (e) {
    log({ level: "error", msg: "harvest collected rows but could not write them", error: e instanceof Error ? e.message : String(e) });
    process.exitCode = 1;
    return;
  }

  // A run that stopped early, or that could not read every entry's links, must
  // NOT look like a clean run to whatever called it. The catch above set no exit
  // code, so automation read a dead run as success.
  if (failure !== null || completed < targets.length || incomplete > 0) {
    log({
      level: "error",
      msg: "harvest did not complete; the files are partial",
      completed,
      of: targets.length,
      incompleteEntries: incomplete,
      failure,
    });
    process.exitCode = 1;
  }
}

main().catch((e) => {
  log({ level: "error", msg: "harvest failed", error: e instanceof Error ? e.message : String(e) });
  process.exit(1);
});
