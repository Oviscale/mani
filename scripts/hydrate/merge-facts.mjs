// Adds infobox facts to an existing hydrate.ts manifest, in place of a
// throwaway script. Each entry gains `facts` built from that entity's own
// Wikidata claims, in the vocabulary its P31 chooses; an entry whose type or
// QID cannot be resolved keeps its gallery and gains no facts, because a wrong
// vocabulary prints a birth date on a building.
//
//   node scripts/hydrate/merge-facts.mjs --manifest <in> --expanded <corpus>
//     --labels <labels.json> --out <out> [--report <report.json>]
import { readFileSync, writeFileSync } from "node:fs";
import { factsFor } from "./wikidata-facts.mjs";
import { entityTypeOf } from "./entity-type.mjs";

/** One manifest, with facts merged in, plus a per-slug account of what happened. */
export function mergeFacts({ manifest, expanded, labels }) {
  const out = [];
  const report = [];
  for (const entry of manifest) {
    const node = expanded.nodes?.[entry.slug];
    const qid = node?.wikidata ?? null;
    const cached = qid ? expanded.properties?.[`claims:${qid}`] : null;
    const claims = cached?.claims ?? null;
    const type = claims ? entityTypeOf(claims) : null;
    const facts = type && qid ? factsFor(claims, labels, type, qid) : [];
    report.push({ slug: entry.slug, qid, type, facts: facts.length });
    out.push(facts.length > 0 ? { ...entry, facts } : entry);
  }
  return { manifest: out, report };
}

function main() {
  const flag = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : null; };
  const read = (f) => JSON.parse(readFileSync(f, "utf8"));
  for (const name of ["--manifest", "--expanded", "--labels", "--out"]) {
    if (!flag(name)) throw new Error(`${name} is required`);
  }
  const { manifest, report } = mergeFacts({
    manifest: read(flag("--manifest")),
    expanded: read(flag("--expanded")),
    labels: read(flag("--labels")),
  });
  writeFileSync(flag("--out"), `${JSON.stringify(manifest, null, 1)}\n`);
  if (flag("--report")) writeFileSync(flag("--report"), `${JSON.stringify(report, null, 1)}\n`);
  const tally = { entries: manifest.length, withFacts: report.filter((r) => r.facts > 0).length, atFloor: report.filter((r) => r.facts >= 4).length, noType: report.filter((r) => !r.type).length, noQid: report.filter((r) => !r.qid).length };
  console.log(JSON.stringify(tally));
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop())) main();
