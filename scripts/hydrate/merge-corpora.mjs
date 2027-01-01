// Merges a second source corpus into the Wikipedia one, so a subject can cite
// both its own article's linked pages and the council, charity, archive,
// academic and news pages gathered for it.
//
// Why this is needed: nineteen Manchester community entities hold 9-11 readable
// Wikipedia sources against a floor of 12, and gatherers found only 1-8
// non-Wikipedia pages each. Neither corpus clears the floor alone.
//
// The base corpus wins every collision. Its source row is the subject's own
// Wikipedia article, which the subject gate was run against, and its pages are
// fetched extracts the writer is already cited against - an archive page must
// not displace either. The extra corpus only ever ADDS.
//
//   node scripts/hydrate/merge-corpora.mjs <base-sources> <base-expanded>
//     <extra-sources> <extra-expanded> <out-sources> <out-expanded>
import { readFileSync, writeFileSync } from "node:fs";

const rowsOf = (file) => (Array.isArray(file) ? file : file?.results ?? []);

/** One corpus from two, plus an account of what the second added. */
export function mergeCorpora(base, extra) {
  const report = { nodesAdded: 0, nodesExtended: 0, pagesAdded: 0, sourcesAdded: 0 };

  const sources = rowsOf(base.sources).map((row) => ({ ...row }));
  const haveSlug = new Set(sources.map((s) => s.slug));
  for (const row of rowsOf(extra.sources)) {
    if (haveSlug.has(row.slug)) continue;
    sources.push({ ...row });
    haveSlug.add(row.slug);
    report.sourcesAdded += 1;
  }

  const nodes = {};
  for (const [slug, node] of Object.entries(base.expanded?.nodes ?? {})) {
    nodes[slug] = { ...node, linked: [...(node.linked ?? [])], files: [...(node.files ?? [])] };
  }
  for (const [slug, node] of Object.entries(extra.expanded?.nodes ?? {})) {
    const held = nodes[slug];
    if (!held) {
      nodes[slug] = { ...node, linked: [...(node.linked ?? [])], files: [...(node.files ?? [])] };
      report.nodesAdded += 1;
      continue;
    }
    const seen = new Set(held.linked);
    let added = 0;
    for (const key of node.linked ?? []) {
      if (seen.has(key)) continue;
      held.linked.push(key);
      seen.add(key);
      added += 1;
    }
    if (added > 0) report.nodesExtended += 1;
  }

  const store = (name, count) => {
    const out = { ...(base.expanded?.[name] ?? {}) };
    for (const [key, value] of Object.entries(extra.expanded?.[name] ?? {})) {
      if (Object.hasOwn(out, key)) continue;
      out[key] = value;
      if (count) report[count] += 1;
    }
    return out;
  };

  return {
    sources,
    expanded: { nodes, pages: store("pages", "pagesAdded"), files: store("files"), properties: store("properties") },
    report,
  };
}

function main() {
  const [bs, be, es, ee, os, oe] = process.argv.slice(2);
  if (!oe) throw new Error("usage: merge-corpora.mjs <base-sources> <base-expanded> <extra-sources> <extra-expanded> <out-sources> <out-expanded>");
  const read = (f) => JSON.parse(readFileSync(f, "utf8"));
  const { sources, expanded, report } = mergeCorpora(
    { sources: read(bs), expanded: read(be) },
    { sources: read(es), expanded: read(ee) },
  );
  writeFileSync(os, JSON.stringify(sources));
  writeFileSync(oe, JSON.stringify(expanded));
  console.log(JSON.stringify({ ...report, sources: sources.length, nodes: Object.keys(expanded.nodes).length }));
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("merge-corpora.mjs")) main();
