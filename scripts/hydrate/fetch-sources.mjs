// Fetches the real source material for hydration. No DB writes, no model calls.
//
// For each node that already cites its own Wikipedia article, this pulls:
//   - the full plain-text article (action=query&prop=extracts&explaintext)
//   - the free-licence lead image, with its Commons sha1 and licence metadata
//   - the Wikidata item id and, where it has one, the subject's official website
//
// Titles are batched 20 at a time, which is what the API is for, and the loop
// sleeps between batches. Nothing here invents anything: a node whose article is
// missing comes back with extract: null and is skipped downstream rather than
// filled in from somewhere else.
//
//   node fetch-sources.mjs <worklist.json> <out.json> [--limit N] [--only slug,slug]
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const [IN, OUT] = process.argv.slice(2);
const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const LIMIT = Number(flag("--limit") ?? 0) || Infinity;
const ONLY = (flag("--only") ?? "").split(",").filter(Boolean);

const UA = "ManiGraph/1.0 (grounded knowledge-graph hydration; https://mani.oviscale.com)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(host, params) {
  const url = `https://${host}/w/api.php?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (response.ok) return response.json();
    if (response.status === 429 || response.status >= 500) { await sleep(2000 * 2 ** attempt); continue; }
    throw new Error(`HTTP ${response.status} ${url}`);
  }
  throw new Error(`gave up after retries: ${url}`);
}

const work = JSON.parse(readFileSync(IN, "utf8"));
const todo = work
  .filter((w) => w.title && Object.values(w.need).some(Boolean))
  .filter((w) => ONLY.length === 0 || ONLY.includes(w.slug))
  .slice(0, LIMIT);

// Resume: a long run must not refetch what it already has.
const done = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : [];
const haveSlug = new Set(done.map((d) => d.slug));
const pending = todo.filter((w) => !haveSlug.has(w.slug));
console.log(`${todo.length} in scope, ${done.length} already fetched, ${pending.length} to fetch`);

const chunk = (xs, n) => xs.reduce((a, x, i) => (i % n ? a[a.length - 1].push(x) : a.push([x]), a), []);
const results = [...done];

for (const [index, batch] of chunk(pending, 20).entries()) {
  const titles = batch.map((b) => b.title).join("|");

  const [images, props] = await Promise.all([
    api("en.wikipedia.org", { action: "query", prop: "pageimages", piprop: "original|name", pilicense: "free", titles, redirects: "1" }),
    api("en.wikipedia.org", { action: "query", prop: "pageprops", ppprop: "wikibase_item", titles, redirects: "1" }),
  ]);

  // One title per request, deliberately. prop=extracts caps exlimit at 1 unless
  // exintro is set, and it does so SILENTLY: a 20-title batch returned the first
  // article's text and `extract: null` for the other nineteen, which read as
  // nineteen subjects with no Wikipedia article rather than as a limit.
  const extractByTitle = new Map();
  for (const item of batch) {
    const payload = await api("en.wikipedia.org", {
      action: "query", prop: "extracts", explaintext: "1", exlimit: "1",
      titles: item.title, redirects: "1",
    });
    const map = new Map();
    for (const n of payload.query?.normalized ?? []) map.set(n.from, n.to);
    for (const r of payload.query?.redirects ?? []) map.set(r.from, r.to);
    let t = item.title;
    for (let hop = 0; hop < 4 && map.has(t); hop += 1) t = map.get(t);
    extractByTitle.set(item.title, (payload.query?.pages ?? []).find((p) => p.title === t) ?? null);
    await sleep(250);
  }

  // Redirects mean the returned title is not always the one asked for, so pages
  // are matched back through the normalisation and redirect tables the API returns.
  const resolve = (payload) => {
    const map = new Map();
    for (const n of payload.query?.normalized ?? []) map.set(n.from, n.to);
    for (const r of payload.query?.redirects ?? []) map.set(r.from, r.to);
    const byTitle = new Map((payload.query?.pages ?? []).map((p) => [p.title, p]));
    return (asked) => {
      let t = asked;
      for (let hop = 0; hop < 4 && map.has(t); hop += 1) t = map.get(t);
      return byTitle.get(t) ?? null;
    };
  };
  const ex = (asked) => extractByTitle.get(asked) ?? null;
  const im = resolve(images);
  const pp = resolve(props);

  for (const item of batch) {
    const page = ex(item.title);
    const imagePage = im(item.title);
    const propsPage = pp(item.title);
    results.push({
      slug: item.slug,
      label: item.label,
      category: item.category,
      need: item.need,
      current: item.current,
      askedTitle: item.title,
      resolvedTitle: page?.title ?? null,
      missing: Boolean(page?.missing),
      extract: page?.extract ?? null,
      articleUrl: page?.title ? `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}` : null,
      imageFile: imagePage?.pageimage ? `File:${imagePage.pageimage}` : null,
      imageOriginal: imagePage?.original?.source ?? null,
      wikidata: propsPage?.pageprops?.wikibase_item ?? null,
    });
  }

  writeFileSync(OUT, JSON.stringify(results, null, 1));
  console.log(`batch ${index + 1}: ${results.length}/${todo.length} fetched`);
  await sleep(1100);
}

// Commons metadata for the lead images: licence, sha1 and attribution, which the
// media-manifest validator requires and which the page API does not return.
const files = [...new Set(results.filter((r) => r.imageFile && !r.commons).map((r) => r.imageFile))];
console.log(`\n${files.length} distinct lead images to look up on Commons`);
const commons = new Map();
for (const [index, batch] of chunk(files, 20).entries()) {
  const payload = await api("commons.wikimedia.org", {
    action: "query", prop: "imageinfo", iiprop: "url|sha1|extmetadata|mime",
    titles: batch.join("|"), redirects: "1",
  });
  for (const page of payload.query?.pages ?? []) {
    const info = page.imageinfo?.[0];
    if (!info) continue;
    const meta = info.extmetadata ?? {};
    const plain = (value) => (value?.value ?? "").replace(/<[^>]*>/g, "").trim() || null;
    commons.set(page.title, {
      url: info.url,
      sha1: info.sha1,
      mime: info.mime,
      descriptionUrl: info.descriptionurl,
      licenseShort: plain(meta.LicenseShortName),
      license: (meta.License?.value ?? "").toLowerCase() || null,
      artist: plain(meta.Artist),
      credit: plain(meta.Credit),
      description: plain(meta.ImageDescription),
    });
  }
  console.log(`commons batch ${index + 1}: ${commons.size}/${files.length}`);
  await sleep(1100);
}
// The API returns page titles with spaces, and imageFile carries the underscored
// form the page API gave; keying on the raw string matched nothing and reported
// every image as unavailable while the lookups had in fact succeeded.
const normalise = (title) => title.replace(/_/g, " ");
const commonsByName = new Map([...commons].map(([title, value]) => [normalise(title), value]));
for (const r of results) {
  if (r.imageFile && commonsByName.has(normalise(r.imageFile))) r.commons = commonsByName.get(normalise(r.imageFile));
}

writeFileSync(OUT, JSON.stringify(results, null, 1));
const withExtract = results.filter((r) => r.extract && r.extract.length > 400).length;
const withImage = results.filter((r) => r.commons?.url).length;
console.log(`\nwrote ${OUT}`);
console.log(`  ${results.length} records; ${withExtract} with a usable article; ${withImage} with a free lead image`);
console.log(`  ${results.filter((r) => r.missing).length} articles missing; ${results.filter((r) => !r.extract).length} with no extract at all`);
