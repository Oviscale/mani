// Fetches the subject's OWN Wikipedia summary extract (grounded facts + the canonical
// article URL) for thin nodes, so a richer summary can be paraphrased from real facts.
// Reads scratchpad thin.json, writes scratchpad extracts.json. No DB writes.
import { readFileSync, writeFileSync } from "node:fs";
const IN = process.argv[2];
const OUT = process.argv[3];
const UA = "ManiGraph/1.0 (grounded knowledge-graph text hydration; contact via repo)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function titleFromUrl(u) {
  const m = /en\.wikipedia\.org\/wiki\/([^?#]+)/.exec(u || "");
  return m ? decodeURIComponent(m[1]) : null;
}
async function getJson(url) {
  for (let a = 0; a < 5; a++) {
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept": "application/json" } });
    if (r.ok) return r.json();
    if (r.status === 429 || r.status === 503) { await sleep(4000 * 2 ** a); continue; }
    if (r.status === 404) return null;
    throw new Error(`HTTP ${r.status} ${url}`);
  }
  throw new Error(`429 after retries ${url}`);
}

const thin = JSON.parse(readFileSync(IN, "utf8")).filter((x) => x.wiki);
const out = [];
for (const n of thin) {
  const title = titleFromUrl(n.wiki);
  if (!title) { out.push({ ...n, title: null, extract: null }); continue; }
  try {
    const j = await getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`);
    out.push({ slug: n.slug, label: n.label, category: n.category, wiki: n.wiki, title,
      oldSummary: n.summary, extract: j?.extract ?? null, desc: j?.description ?? null });
    console.error(`ok ${n.slug} (${(j?.extract||"").length}c)`);
  } catch (e) { out.push({ slug: n.slug, label: n.label, wiki: n.wiki, title, extract: null, error: String(e).slice(0,100) }); console.error(`ERR ${n.slug} ${e}`); }
  await sleep(1500);
}
writeFileSync(OUT, JSON.stringify(out, null, 1));
console.error(`wrote ${out.length} -> ${OUT}; with extract: ${out.filter((x)=>x.extract).length}`);
