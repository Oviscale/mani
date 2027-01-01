// Fetches the English label for every Wikidata QID the cached claims refer to.
//
// Without this the facts mapper can emit almost nothing. A claim whose value is
// an entity reference - occupation, birthplace, founder, local authority - is
// skipped unless its QID has a label, because emitting "Q12345" as a fact value
// would publish a database key where a reader expects a word. Measured 1 January
// 2027: 2,615 QIDs are referenced and 75 have a cached label, which caps the
// facts floor at 4 entities out of 226. With the labels it is about 89.
//
// wbgetentities takes 50 ids a call, so this is ~53 requests, not 2,615.
//
//   node fetch-wikidata-labels.mjs <expanded.json> <out-labels.json>
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const [EXPANDED, OUT] = process.argv.slice(2);
if (!EXPANDED || !OUT) {
  console.error("node fetch-wikidata-labels.mjs <expanded.json> <out-labels.json>");
  process.exit(1);
}

const expanded = JSON.parse(readFileSync(EXPANDED, "utf8"));
const props = expanded.properties ?? {};

// Every QID that appears as a claim VALUE, plus the subject QIDs themselves -
// a fact's source_url names the subject, and a few subjects are also referenced
// as values by other nodes.
const wanted = new Set();
for (const [key, held] of Object.entries(props)) {
  const qid = key.startsWith("claims:") ? key.slice(7) : null;
  if (qid) wanted.add(qid);
  for (const statements of Object.values(held?.claims ?? {})) {
    for (const st of statements ?? []) {
      const v = st?.mainsnak?.datavalue?.value;
      if (v && typeof v === "object" && typeof v.id === "string" && /^Q\d+$/.test(v.id)) wanted.add(v.id);
      // Unit QIDs arrive as a full URL on quantity values, e.g.
      // "http://www.wikidata.org/entity/Q828224". Without the unit a population
      // or an area is a bare number, which the mapper drops.
      if (v && typeof v === "object" && typeof v.unit === "string") {
        const m = v.unit.match(/\/(Q\d+)$/);
        if (m) wanted.add(m[1]);
      }
      for (const qs of Object.values(st?.qualifiers ?? {})) {
        for (const q of qs ?? []) {
          const qv = q?.datavalue?.value;
          if (qv && typeof qv === "object" && typeof qv.id === "string" && /^Q\d+$/.test(qv.id)) wanted.add(qv.id);
        }
      }
    }
  }
}

// Resume: a run that stops partway keeps what it fetched.
const labels = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : {};
const todo = [...wanted].filter((q) => !(q in labels));
console.log(`${wanted.size} QIDs referenced, ${Object.keys(labels).length} already held, ${todo.length} to fetch`);
if (todo.length === 0) { console.log("nothing to do"); process.exit(0); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = "mani-hydration/1.0 (https://mani.oviscale.com)";
let fetched = 0;
let missing = 0;

for (let i = 0; i < todo.length; i += 50) {
  const batch = todo.slice(i, i + 50);
  const url = new URL("https://www.wikidata.org/w/api.php");
  url.search = new URLSearchParams({
    action: "wbgetentities", ids: batch.join("|"), props: "labels",
    languages: "en", format: "json", origin: "*",
  }).toString();
  let body;
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (!res.ok) { console.error(`  batch ${i / 50 + 1}: HTTP ${res.status}, retrying once`); await sleep(3000); body = await (await fetch(url, { headers: { "User-Agent": UA } })).json(); }
    else body = await res.json();
  } catch (error) { console.error(`  batch ${i / 50 + 1}: ${error.message}`); await sleep(2000); continue; }

  for (const [qid, entity] of Object.entries(body?.entities ?? {})) {
    const label = entity?.labels?.en?.value;
    // A QID with no English label is recorded as null, not left absent, so the
    // next run does not ask for it again and the mapper can tell "no label
    // exists" from "not looked up yet".
    if (label) { labels[qid] = label; fetched += 1; } else { labels[qid] = null; missing += 1; }
  }
  writeFileSync(OUT, JSON.stringify(labels, null, 1));
  if ((i / 50 + 1) % 10 === 0) console.log(`  ${Math.min(i + 50, todo.length)}/${todo.length}`);
  await sleep(1000);
}

const held = Object.values(labels).filter(Boolean).length;
console.log(`\n${fetched} labelled this run, ${missing} have no English label`);
console.log(`${held} of ${Object.keys(labels).length} QIDs now carry a label`);
if (held === 0) { console.error("REFUSING to call this a success: nothing was labelled."); process.exit(1); }
console.log(`wrote ${OUT}`);
