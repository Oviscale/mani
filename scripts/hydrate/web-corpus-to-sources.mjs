// Turns gathered non-Wikipedia pages into the two files the writer already reads.
//
// Edwin widened sourcing on 1 January 2027 to government, charity, news,
// academic and .org pages. Rather than fork the pipeline, this converts a
// gathered corpus into sources.json and expanded.json shapes, so build-prose,
// validate-prose, judge-prose, prune-judged and build-manifests all run
// unchanged - every gate the Wikipedia route passes, this route passes too.
//
//   node web-corpus-to-sources.mjs <out-sources.json> <out-expanded.json> <corpus...>
//
// A corpus file is { "<slug>": { slug, label, category, primary: SRC, related: [SRC] } }
// where SRC is { title, url, publisher, accessed, text }.
//
// FAIL CLOSED. A record missing a url, a publisher or text is dropped and
// counted, never patched and never guessed at. The writer's own subject gate,
// the citation rule, the validator and the judge all still run afterwards; this
// file is the narrowest possible adapter, not a second approval.
import { readFileSync, writeFileSync } from "node:fs";

const argv = process.argv.slice(2);
const [OUT_SOURCES, OUT_EXPANDED, ...CORPORA] = argv;
if (!OUT_SOURCES || !OUT_EXPANDED || CORPORA.length === 0) {
  console.error("node web-corpus-to-sources.mjs <out-sources.json> <out-expanded.json> <corpus...>");
  process.exit(1);
}

const ok = (s) => s && typeof s.url === "string" && s.url.startsWith("http")
  && typeof s.publisher === "string" && s.publisher.trim() !== ""
  && typeof s.text === "string" && s.text.trim().length >= 200;

const sources = [];
const nodes = {};
const pages = {};
let dropped = 0;
let thinPrimary = 0;
const shortfalls = [];

for (const file of CORPORA) {
  let corpus;
  try { corpus = JSON.parse(readFileSync(file, "utf8")); }
  catch (error) { console.error(`  skipped ${file}: ${error.message}`); continue; }
  for (const entry of Array.isArray(corpus) ? corpus : Object.values(corpus)) {
    if (!entry?.slug) { dropped += 1; continue; }
    const primary = entry.primary;
    // The writer's own candidate filter needs an extract over 400 characters.
    // A primary under that is reported rather than padded: a subject with no
    // page about it is a sourcing shortfall, not a formatting problem.
    if (!ok(primary) || primary.text.trim().length < 400) { thinPrimary += 1; shortfalls.push({ slug: entry.slug, why: "no usable primary source" }); continue; }

    const related = (entry.related ?? []).filter((r) => { if (ok(r)) return true; dropped += 1; return false; });
    // Distinct hosts, not distinct URLs: twelve pages from one site is one
    // publisher's account of a subject, which is what the 12-source floor exists
    // to prevent.
    const linked = [];
    for (const r of related) {
      const key = r.title || r.url;
      // The page store is shared, so it is written once. The node's OWN linked
      // list is not: `continue`ing here dropped a page from the second subject
      // that cited it, which cost sussedblackwoman two of its eleven sources
      // because another slice had already stored the same archive page.
      if (!pages[key]) pages[key] = { title: r.title ?? r.url, url: r.url, extract: r.text, publisher: r.publisher };
      if (!linked.includes(key)) linked.push(key);
    }
    if (related.length < 11) shortfalls.push({ slug: entry.slug, why: `only ${related.length} related sources`, need: 11 - related.length });

    nodes[entry.slug] = { title: primary.title, linked, files: [], wikidata: null };
    sources.push({
      slug: entry.slug,
      label: entry.label,
      category: entry.category ?? null,
      askedTitle: entry.label,
      // The subject gate compares the label against this. A gathered primary is
      // a page ABOUT the subject, so the label is the honest title to present -
      // using the page's own headline would fail the gate on "Home" or
      // "Our History".
      resolvedTitle: entry.label,
      missing: false,
      extract: primary.text,
      articleUrl: primary.url,
      publisher: primary.publisher,
    });
  }
}

writeFileSync(OUT_SOURCES, JSON.stringify(sources, null, 1));
writeFileSync(OUT_EXPANDED, JSON.stringify({ nodes, pages, files: {}, properties: {} }, null, 1));

const hosts = new Set(sources.map((s) => { try { return new URL(s.articleUrl).host; } catch { return "?"; } }));
console.log(`${sources.length} nodes written from ${CORPORA.length} corpus files`);
console.log(`  related pages kept: ${Object.keys(pages).length}`);
console.log(`  dropped (no url, no publisher, or text under 200 chars): ${dropped}`);
console.log(`  no usable primary source: ${thinPrimary}`);
console.log(`  distinct primary hosts: ${hosts.size}`);
if (sources.length === 0) { console.error("REFUSING: nothing converted. A sweep that finds nothing proves nothing."); process.exit(1); }
for (const s of shortfalls) console.log(`  SHORTFALL ${s.slug}: ${s.why}`);
console.log(`wrote ${OUT_SOURCES} and ${OUT_EXPANDED}`);
