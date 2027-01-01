// Second fetch pass: everything layer 1 and layer 2 need that the subject's own
// article does not supply on its own.
//
// The documented floors (HYDRATION-PLAN-GROKIPEDIA-PARITY.md 6.1) are 12 distinct
// CITED sources for layer 1 and 20 for layer 2, so one Wikipedia article can never
// reach either. For each node this pass therefore fetches:
//
//   - the articles the subject's own lead section links to, with their intros,
//     so a statement about a linked subject can cite the page it came from
//   - every free Commons image used on the article, with licence and sha1
//   - the Wikidata claims, with property labels, for the typed infobox rows
//
// Nothing is invented and nothing unread is cited: every URL written here was
// fetched in this run and its text is carried alongside it, so the writing stage
// can only cite pages it has actually been given.
//
//   node fetch-expand.mjs <sources.json> <out.json> [--limit N]
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const argv = process.argv.slice(2);
const [IN, OUT] = argv;
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const LIMIT = Number(flag("--limit") ?? 0) || Infinity;
const ONLY = new Set(String(flag("--only") ?? "").split(",").map((s) => s.trim()).filter(Boolean));

const UA = "ManiGraph/1.0 (grounded knowledge-graph hydration; https://mani.oviscale.com)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(host, params) {
  const url = `https://${host}/w/api.php?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (response.ok) return response.json();
    if (response.status === 429 || response.status >= 500) { await sleep(2000 * 2 ** attempt); continue; }
    if (response.status === 404) return null;
    throw new Error(`HTTP ${response.status} ${url}`);
  }
  throw new Error(`gave up after retries: ${url}`);
}

const chunk = (xs, n) => xs.reduce((a, x, i) => (i % n ? a[a.length - 1].push(x) : a.push([x]), a), []);
const plain = (value) => (value?.value ?? "").replace(/<[^>]*>/g, "").trim() || null;

const sources = JSON.parse(readFileSync(IN, "utf8"));
const usable = sources
  .filter((s) => s.extract && s.extract.length > 300)
  .filter((s) => ONLY.size === 0 || ONLY.has(s.slug))
  .slice(0, LIMIT);

// Caches shared across every node, because the corpus overlaps heavily: the same
// Manchester article is linked from dozens of subjects and must be fetched once.
const state = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : { nodes: {}, pages: {}, files: {}, properties: {} };
state.nodes ??= {}; state.pages ??= {}; state.files ??= {}; state.properties ??= {};

const pendingPages = new Set();
const pendingFiles = new Set();

function resolver(payload) {
  const map = new Map();
  for (const n of payload?.query?.normalized ?? []) map.set(n.from, n.to);
  for (const r of payload?.query?.redirects ?? []) map.set(r.from, r.to);
  const byTitle = new Map((payload?.query?.pages ?? []).map((p) => [p.title, p]));
  return (asked) => {
    let t = asked;
    for (let hop = 0; hop < 4 && map.has(t); hop += 1) t = map.get(t);
    return byTitle.get(t) ?? null;
  };
}

// Every link on the article, not the first 200.
//
// The API returns links ALPHABETICALLY and caps a page at 200, handing back a
// `plcontinue` token for the rest. That token was ignored. On a long article the
// first 200 titles are things like "1872 FA Cup final" through "1948 FA Cup
// final", and exactly ONE of Alex Ferguson's first 200 links appears in his
// article text - so the richest subject on the site was left with a single usable
// source while a short article, whose links fit in one page, got all of them.
// The more important the subject, the worse its sourcing: the bug ran backwards.
//
// Capped at 3000 links, which is well past the longest article here and stops a
// pathological page looping.
async function allLinks(title) {
  const links = [];
  let cont = null;
  for (let page = 0; page < 15; page += 1) {
    const payload = await api("en.wikipedia.org", {
      action: "query", prop: "links", plnamespace: "0", pllimit: "500",
      titles: title, redirects: "1", ...(cont ? { plcontinue: cont } : {}),
    });
    links.push(...((payload?.query?.pages ?? [])[0]?.links ?? []));
    cont = payload?.continue?.plcontinue ?? null;
    if (!cont || links.length >= 3000) break;
  }
  return { query: { pages: [{ links }] } };
}

// ---- 1. per node: the lead section's links, and the article's images ----
const todo = usable.filter((s) => !state.nodes[s.slug]);
console.log(`${usable.length} nodes with an article; ${todo.length} still to expand`);

for (const [index, node] of todo.entries()) {
  const title = node.resolvedTitle;
  const [linkPayload, images] = await Promise.all([
    allLinks(title),
    api("en.wikipedia.org", { action: "query", prop: "images", imlimit: "60", titles: title, redirects: "1" }),
  ]);

  // The whole article's links, not the lead section's. Afflecks' lead links to
  // eight pages in all, four of them templates, which is nowhere near the twelve
  // distinct cited sources layer 1 asks for.
  //
  // Relevance comes from the article text instead of from position in the markup:
  // a link counts only when its title actually appears in the extract, so the
  // subject is genuinely discussed there and not merely cross-referenced in a
  // navigation box. They are then ordered by where they are first discussed.
  const body = node.extract ?? "";
  const candidates = ((linkPayload?.query?.pages ?? [])[0]?.links ?? [])
    .map((l) => l.title)
    .filter((t) => t && t !== title);
  const linked = [...new Set(candidates)]
    .map((t) => ({ t, at: body.indexOf(t.replace(/ \(.*\)$/, "")) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((x) => x.t)
    .slice(0, 40);

  const files = ((images?.query?.pages ?? [])[0]?.images ?? [])
    .map((i) => i.title)
    .filter((t) => /\.(jpe?g|png|webp|gif)$/i.test(t))
    // SVG icons, maps of the UK and the usual boilerplate are not pictures OF
    // the subject; they would pass a licence check and say nothing.
    .filter((t) => !/(commons-logo|wiki(pedia|media)|flag of|coat of arms|question book|edit-|ambox|symbol|icon|padlock|red pog|blue pog|location map|openstreetmap)/i.test(t))
    .slice(0, 8);

  state.nodes[node.slug] = { title, linked, files, wikidata: node.wikidata ?? null };
  for (const l of linked) if (!state.pages[l]) pendingPages.add(l);
  for (const f of files) if (!state.files[f]) pendingFiles.add(f);

  if ((index + 1) % 10 === 0) {
    writeFileSync(OUT, JSON.stringify(state));
    console.log(`  expanded ${index + 1}/${todo.length} (${pendingPages.size} pages, ${pendingFiles.size} files queued)`);
  }
  await sleep(400);
}
writeFileSync(OUT, JSON.stringify(state));

// Anything queued by an earlier interrupted run.
for (const node of Object.values(state.nodes)) {
  for (const l of node.linked) if (!state.pages[l]) pendingPages.add(l);
  for (const f of node.files) if (!state.files[f]) pendingFiles.add(f);
}

// ---- 2. the linked articles' intros, batched twenty at a time ----
const pageList = [...pendingPages];
console.log(`\n${pageList.length} distinct linked articles to read`);
for (const [index, batch] of chunk(pageList, 20).entries()) {
  const payload = await api("en.wikipedia.org", {
    action: "query", prop: "extracts", exintro: "1", explaintext: "1", exlimit: "20",
    titles: batch.join("|"), redirects: "1",
  });
  const find = resolver(payload);
  for (const asked of batch) {
    const page = find(asked);
    state.pages[asked] = page?.extract
      ? { title: page.title, extract: page.extract, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}` }
      : null;
  }
  if ((index + 1) % 5 === 0) writeFileSync(OUT, JSON.stringify(state));
  console.log(`  pages ${Math.min((index + 1) * 20, pageList.length)}/${pageList.length}`);
  await sleep(900);
}
writeFileSync(OUT, JSON.stringify(state));

// ---- 3. the images' licence, checksum and credit, from Commons ----
const fileList = [...pendingFiles];
console.log(`\n${fileList.length} distinct images to check on Commons`);
for (const [index, batch] of chunk(fileList, 20).entries()) {
  const payload = await api("commons.wikimedia.org", {
    action: "query", prop: "imageinfo", iiprop: "url|sha1|extmetadata|mime|size",
    titles: batch.join("|"), redirects: "1",
  });
  const find = resolver(payload);
  for (const asked of batch) {
    const page = find(asked);
    const info = page?.imageinfo?.[0];
    const meta = info?.extmetadata ?? {};
    state.files[asked] = info
      ? {
        title: page.title,
        url: info.url,
        descriptionUrl: info.descriptionurl,
        sha1: info.sha1,
        mime: info.mime,
        width: info.width,
        height: info.height,
        licenseShort: plain(meta.LicenseShortName),
        license: (meta.License?.value ?? "").toLowerCase() || null,
        artist: plain(meta.Artist),
        credit: plain(meta.Credit),
        description: plain(meta.ImageDescription),
      }
      : null;
  }
  if ((index + 1) % 5 === 0) writeFileSync(OUT, JSON.stringify(state));
  console.log(`  files ${Math.min((index + 1) * 20, fileList.length)}/${fileList.length}`);
  await sleep(900);
}
writeFileSync(OUT, JSON.stringify(state));

// ---- 4. Wikidata claims, for the typed infobox rows ----
const items = [...new Set(Object.values(state.nodes).map((n) => n.wikidata).filter(Boolean))]
  .filter((q) => !state.properties[`claims:${q}`]);
console.log(`\n${items.length} Wikidata items to read`);
for (const [index, batch] of chunk(items, 25).entries()) {
  const payload = await api("www.wikidata.org", {
    action: "wbgetentities", ids: batch.join("|"), props: "claims|labels", languages: "en",
  });
  for (const [id, entity] of Object.entries(payload?.entities ?? {})) {
    state.properties[`claims:${id}`] = { label: entity.labels?.en?.value ?? null, claims: entity.claims ?? {} };
  }
  console.log(`  items ${Math.min((index + 1) * 25, items.length)}/${items.length}`);
  await sleep(900);
}
writeFileSync(OUT, JSON.stringify(state));

const linkedCount = Object.values(state.pages).filter(Boolean).length;
const fileCount = Object.values(state.files).filter(Boolean).length;
console.log(`\nwrote ${OUT}`);
console.log(`  ${Object.keys(state.nodes).length} nodes expanded`);
console.log(`  ${linkedCount} linked articles read, ${Object.keys(state.pages).length - linkedCount} unreadable`);
console.log(`  ${fileCount} images with Commons metadata`);
console.log(`  ${Object.keys(state.properties).length} Wikidata items`);
