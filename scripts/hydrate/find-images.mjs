// Finds a publishable image for the nodes that have none.
//
// Measured against production on 30 December 2026: 84 of 270 published entries
// carry no image. The lead-image route used earlier - the article's own
// pageimages - found nothing for any of them, because those articles have no free
// lead image. Wikidata P18 covers 12. So the search has to be wider, and the
// widening is where the danger is: a Commons search for "Castlefield" returns
// plenty of files, and publishing the wrong one under an entry is worse than
// publishing none.
//
// Four routes are tried in order, best provenance first:
//
//   1. Wikidata P18 - the item's own image statement, chosen by an editor.
//   2. The article's lead image (pageimages, free licences only).
//   3. The article's own file list, which is at least a file an editor put on the
//      subject's page.
//   4. Commons search, which is the only route that can return something about a
//      different subject entirely.
//
// Every candidate from every route then has to pass the SAME two gates:
//
//   - a free licence, with public domain excluded. "Public domain" on Commons is
//     one label over US-only, Swedish and Israeli bases, and this site publishes
//     from the UK.
//   - a subject gate. Route 4 is scored hardest: the file's title or description
//     must contain the subject's name, not merely a word from it, so "Manchester
//     Town Hall" does not satisfy "Manchester Ship Canal".
//
// A node with no candidate that passes is left without an image and listed, rather
// than given the closest thing found.
//
//   node find-images.mjs <expanded.json> <out.json> [--limit N] [--only slug,...]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";

const argv = process.argv.slice(2);
const [EXPANDED, OUT] = argv;
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const LIMIT = Number(flag("--limit") ?? 0) || Infinity;
const ONLY = (flag("--only") ?? "").split(",").filter(Boolean);
// Commons CirrusSearch answered "cirrussearch-too-busy-error" to almost every
// query while this was written, and the backoff for it dominated the run: two
// nodes in several minutes. The search route is the last and least trustworthy of
// the five anyway, so it can be left out and run again later. A node skipped this
// way is never recorded as having no image - searchSkipped marks it for a retry.
const NO_SEARCH = argv.includes("--no-search");
// The Commons filename-search route suggests; it does not publish. See
// image-routes.mjs for what was measured. This flag overrides that, for a run
// whose output an editor is going to read rather than apply.
const ALLOW_SEARCH_ROUTE = argv.includes("--allow-search-route");
// Coordinates for subjects with no Wikipedia article, so the geotagged route has
// somewhere to look. A small community centre has no article and therefore no
// coordinates, which is exactly the case where a Geograph photograph is the only
// free picture that will ever exist.
const COORDS = flag("--coords") ? JSON.parse(readFileSync(flag("--coords"), "utf8")) : {};

const UA = "ManiGraph/1.0 (grounded knowledge-graph hydration; https://mani.oviscale.com)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const plain = (v) => (v?.value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() || null;

// One request per host per second.
const lastCall = new Map();
async function api(host, params) {
  const wait = (lastCall.get(host) ?? 0) + 1000 - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall.set(host, Date.now());
  const url = `https://${host}/w/api.php?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (r.ok) {
      const body = await r.json();
      // MediaWiki reports a BUSY SEARCH inside an HTTP 200:
      // {"error":{"code":"cirrussearch-too-busy-error"}}. Reading only the status
      // made that look like a subject with no images at all, and the first trial
      // run reported 9 of 10 nodes as having no image on the strength of it. A
      // retryable error is retried; any other error is raised, never silently
      // turned into an empty result.
      if (body?.error) {
        const code = body.error.code ?? "unknown";
        if (/busy|ratelimit|readonly|maxlag/i.test(code)) { await sleep(Math.min(45_000, 3000 * 2 ** attempt)); continue; }
        throw new Error(`${code}: ${String(body.error.info ?? "").slice(0, 120)}`);
      }
      return body;
    }
    if (r.status === 429 || r.status >= 500) { await sleep(2000 * 2 ** attempt); continue; }
    if (r.status === 404) return null;
    throw new Error(`HTTP ${r.status} ${url}`);
  }
  throw new Error(`gave up after retries: ${url}`);
}

// The licence map, and the reason public domain is not in it: across 891 fetched
// file records Commons used exactly one public-domain label, "pd", over US-only,
// Swedish and Israeli bases. One label cannot carry a rights decision for a UK
// site, so those files are not published.
const FREE = new Map([
  ["cc0", "CC0"], ["cc-by-2.0", "CC BY 2.0"], ["cc-by-3.0", "CC BY 3.0"], ["cc-by-4.0", "CC BY 4.0"],
  ["cc-by-sa-2.0", "CC BY-SA 2.0"], ["cc-by-sa-3.0", "CC BY-SA 3.0"], ["cc-by-sa-4.0", "CC BY-SA 4.0"],
  ["cc-by-sa-3.0-de", "CC BY-SA 3.0 DE"], ["cc-by-sa-2.0-uk", "CC BY-SA 2.0 UK"],
  // PUBLIC DOMAIN IS NOT ON THIS LIST, and the reason changed twice in one day.
  //
  // It was excluded first on a UK-law argument, then ADDED after an audit found 32
  // published rows already carrying "Public domain" - which looked like the site's
  // real standard. It is excluded again because that reading was wrong. The
  // repository's own validator, src/lib/content/media-manifest.ts, publishes CC
  // licences ONLY; its FREE_LICENCES map has no public-domain entry. So the 32 live
  // rows are legacy data that predates that gate, not the policy it enforces, and a
  // finder that accepts public domain just produces candidates the publisher will
  // refuse. Measured across the 84 imageless nodes, the whole disagreement is worth
  // exactly one entry, tom-kilburn.
  //
  // The rule this file follows: agree with the gate that publishes, not with rows
  // that got in before it existed.
]);

// Public-domain bases that are a statement about UNITED STATES law only - a work
// of the US federal government is free in the US and may still be in copyright in
// the UK - are refused by the SAME construction as everything else: they are not
// on the allow-list above. pd-usgov, pd-us, pd-1923 and the rest are simply absent
// from FREE, so FREE.get returns undefined and the file is not published.
//
// An explicit US_ONLY set was written here first and a mutation test showed it
// could never fire: nothing in it was in FREE, so removing the whole set changed
// no answer. That is the second dead guard this file has grown and the second one
// taken out. The control rows for pd-usgov, pd-usgov-nasa, pd-us, pd-1923 and the
// rest are what hold the rule, and they fail the moment a pd-us* key is added to
// FREE. The one thing to be careful of is the canonical() mapping below: it turns
// the spelled-out "Public domain" into "pd", and it must NOT be widened to swallow
// "PD-US", which is why its pattern is anchored at both ends.

/**
 * The licence a file may be published under, or null.
 *
 * Commons does not always fill the machine-readable `License` field, so
 * LicenseShortName is read as a second signal - but ONLY when it names a VERSIONED
 * Creative Commons licence. A bare "Attribution" is not a licence, and the two
 * files that prompted this rule prove it. File:James Chadwick.jpg, the portrait
 * Wikidata names as the subject's image, carries LicenseShortName "Attribution"
 * with no License, no LicenseUrl, no UsageTerms and no permission statement at
 * all; its author is Los Alamos National Laboratory, so its real basis is almost
 * certainly US-government public domain, which this site does not publish from the
 * UK. File:BernardLovell.jpg carries the same short name and, as its whole
 * permission, a quoted email: "They are copyright free although we would like
 * credit to be assigned to Jodrell Bank, University of Manchester, if possible
 * somewhere!" That is a courtesy, not a grant, and its author field reads
 * "Unknown author Unknown author".
 *
 * Two reviewers split on this. The one that called it RISKY was right: the
 * {{Attribution}} template takes its terms from free text an uploader wrote, so
 * the short name alone tells you nothing you can rely on. Accepting it would have
 * published both files. The repository's own validator refused them anyway, which
 * is the only reason nothing went live - a second gate caught what this one let
 * through, and that is luck, not design.
 *
 * Public domain is refused by construction rather than by a guard: SHORT_NAME is an
 * ALLOW-LIST and no public-domain label is on it. An explicit `if (/public
 * domain/)` line was written here first and a mutation test showed it could never
 * fire, so it is gone; the control rows are what hold the rule, and they fail the
 * moment a PD pattern is added below. Measured on the 84 imageless nodes, the
 * exclusion costs exactly one entry.
 */
// Both signals are canonicalised into the SAME code and looked up in the SAME
// allow-list, so the two paths cannot disagree. An earlier version matched the
// short name with its own regexes and drifted at once: "cc-by-2.5" was refused as
// a code and accepted as a short name, and - the defect that mattered - the
// patterns had no end anchor, so a file licensed "CC BY-SA 3.0 igo" was published
// credited as plain "CC BY-SA 3.0". The IGO port is a separate licence with its
// own deed, and four real Commons files carry it with the License field empty, so
// the fallback's main effect was to mislabel them. An adversarial review found it;
// "10 of 10 mutants killed" had been self-graded, and 13 of 14 mutants that
// reviewer wrote survived.
//
// Anything not on the list is refused, including every public-domain spelling and
// every jurisdiction port. That is the point of an allow-list: a label nobody has
// checked is not a licence to publish under.
const canonical = (name) => String(name ?? "").trim().toLowerCase()
  .replace(/\s+/g, "-")
  .replace(/^cc0-1\.0.*$/, "cc0")
  // There is no public-domain mapping here. One was added when public domain was
  // briefly on the allow-list and left behind when it came off; with "pd" gone
  // from FREE the mapping resolved to a key that does not exist, so it changed no
  // answer and a mutation that widened it to swallow "PD-US" survived untouched.
  // Third dead line removed from this file today. Public domain is refused by the
  // allow-list, and the control rows for pd, pd-old-70, pd-art, PDM-owner and the
  // pd-us* family are what hold it.
  ;

function freeLicence(meta) {
  const code = String(meta.licence ?? "").trim().toLowerCase();
  if (code) return FREE.get(code) ?? null; // a stated code is the answer, whatever it is
  return FREE.get(canonical(meta.licenceName)) ?? null;
}

const here = fileURLToPath(new URL(".", import.meta.url)).replace(/[\\/]$/, "");
// The same folding the subject gate uses: accents down, case down, punctuation out.
// Imported rather than rewritten, so a name that gate treats as equal is treated as
// equal here too.
const { contentTokens } = await import(pathToFileURL(`${here}/subject-match.mjs`).href);
const { publishableRoute } = await import(pathToFileURL(`${here}/image-routes.mjs`).href);

const normalise = (f) => String(f).replace(/^File:/i, "").replace(/_/g, " ").trim();
const words = (s) => contentTokens(String(s));

// Does this file plausibly depict THIS subject? The file's own words must contain
// the subject's distinctive words - all of them, in order-free form, after the
// generic ones are dropped. "Manchester Town Hall" fails "Manchester Ship Canal"
// because "ship" and "canal" are absent.
const STOP = new Set(["the", "a", "an", "of", "and", "in", "on", "at", "for", "to", "de", "la", "le"]);
function depicts(label, file, description, strict) {
  const want = words(label).filter((w) => !STOP.has(w) && w.length > 2);
  if (want.length === 0) return false;
  const have = new Set(words(`${normalise(file)} ${description ?? ""}`));
  const hits = want.filter((w) => have.has(w)).length;
  // A one-word name cannot be gated on a file name at all. "Afflecks Tree,
  // Lancashire" contains "Afflecks" and is a tree in the wrong county;
  // "Castlefield Basin, Manchester" has exactly the same shape and is correct. The
  // only thing separating them is knowing which place is which, which this does
  // not, so a search result is never accepted for a one-word subject. Those nodes
  // take an image from Wikidata or their own article, where an editor chose it, or
  // they take none.
  if (strict && want.length < 2) return false;
  // A loose route only has to agree on most of the name - "Chetham's School of
  // Music" against "Chethams School Manchester" is two of three - while the search
  // route, which can return anything, has to agree on all of it.
  return strict ? hits === want.length : hits >= Math.max(1, Math.ceil(want.length * 2 / 3));
}

// The API takes 50 titles a call; this took the first 20 and threw the rest away,
// so a candidate past the twentieth came back as "no metadata" and was refused for
// having none. Fourteen of the nodes reported as having no image had candidates
// lost that way. Now every candidate is looked up, in batches.
async function fileMeta(titles) {
  if (titles.length === 0) return [];
  const batches = [];
  for (let i = 0; i < titles.length; i += 20) batches.push(titles.slice(i, i + 20));
  const pages = [];
  for (const batch of batches) {
    const data = await api("commons.wikimedia.org", {
      action: "query", prop: "imageinfo",
      iiprop: "url|extmetadata|size", iiurlwidth: "1600",
      titles: batch.map((t) => `File:${normalise(t)}`).join("|"),
    });
    pages.push(...(data?.query?.pages ?? []));
  }
  return pages.filter((p) => p.imageinfo?.[0]).map((p) => {
    const info = p.imageinfo[0];
    const meta = info.extmetadata ?? {};
    return {
      file: normalise(p.title),
      url: info.thumburl ?? info.url,
      width: info.thumbwidth ?? info.width,
      height: info.thumbheight ?? info.height,
      licence: (plain(meta.License) ?? "").toLowerCase(),
      licenceName: plain(meta.LicenseShortName),
      artist: plain(meta.Artist),
      credit: plain(meta.Credit),
      description: plain(meta.ImageDescription),
      objectName: plain(meta.ObjectName),
    };
  });
}

const expanded = JSON.parse(readFileSync(EXPANDED, "utf8"));
const nodes = expanded.nodes ?? {};
const props = expanded.properties ?? {};

// The target list is an argument. The default is a sibling file that only exists
// where the list happens to have been written, so without --targets this raised
// ENOENT on a path the caller never chose - which reads as a broken script rather
// than a missing argument.
const TARGETS = flag("--targets") ?? `${here}/imageless.json`;
if (!existsSync(TARGETS)) {
  console.error(`no target list at ${TARGETS}`);
  console.error("  node find-images.mjs <expanded.json> <out.json> --targets <imageless.json>");
  console.error("  each row: { slug, label, category, content_location }");
  process.exit(1);
}
const targets = JSON.parse(readFileSync(TARGETS, "utf8"))
  .filter((t) => ONLY.length === 0 || ONLY.includes(t.slug))
  .slice(0, LIMIT);

const out = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : {};
let searchFailed = null;

// A route that fails must not take the others with it. The Wikidata call below was
// asking wbgetclaims for "P18|P373"; that endpoint takes ONE property, so it
// answered param-invalid, the error was raised, and the raise aborted the whole
// node - article lead, article images, category and search included. The run that
// found 13 images became a run that found 0 and reported 39 errors, and nothing
// about the images had changed. Each route now records its own failure and the
// rest still run. A failure is kept, not swallowed: a node with a failed route is
// never written down as a subject with no free image.
const routeFaults = [];
async function route(name, fn) {
  try { return await fn(); }
  catch (error) { routeFaults.push(`${name}: ${String(error.message).slice(0, 90)}`); return null; }
}

async function candidatesFor(target) {
  const { slug, label } = target;
  const node = nodes[slug];
  const found = [];
  searchFailed = null;
  routeFaults.length = 0;

  // 2 and 3 first, because the article is also how a node with no cached record
  // finds its Wikidata item. 37 of the 84 imageless nodes had never been fetched at
  // all, so they had no title and no QID, and every Wikidata route was dead for
  // them before it started.
  const title = node?.title ?? label;
  const page = await route("article", () => api("en.wikipedia.org", {
    action: "query", titles: title, redirects: "1",
    prop: "pageimages|images|pageprops|coordinates", ppprop: "wikibase_item",
    piprop: "name", pilicense: "free", imlimit: "40",
  }));
  const first = page?.query?.pages?.[0];

  // 1. Wikidata P18, from the cache when we have it and from the article's own
  // item when we do not. wbgetentities, because wbgetclaims takes a single
  // property and silently refuses a pipe-separated pair.
  const qid = node?.wikidata ?? first?.pageprops?.wikibase_item ?? null;
  let claims = qid ? props[`claims:${qid}`]?.claims ?? null : null;
  if (qid && !claims) {
    const live = await route("wikidata", () => api("www.wikidata.org", {
      action: "wbgetentities", ids: qid, props: "claims",
    }));
    claims = live?.entities?.[qid]?.claims ?? null;
  }
  const p18 = claims?.P18?.[0]?.mainsnak?.datavalue?.value ?? null;
  if (p18) found.push({ file: p18, route: "wikidata P18", strict: false });
  if (first?.pageimage) found.push({ file: first.pageimage, route: "article lead", strict: false });
  for (const im of first?.images ?? []) {
    if (/\.(svg|ogg|webm|ogv|pdf)$/i.test(im.title)) continue;
    if (/^File:(Commons-logo|Wiki|Edit-|Folder|Symbol|Question|Red pog|Blue pog|Flag of)/i.test(im.title)) continue;
    found.push({ file: im.title, route: "article image", strict: false });
  }

  // 4. The subject's own Commons category, named by Wikidata P373. This does NOT
  // go through CirrusSearch, which was returning "cirrussearch-too-busy-error" for
  // most queries while this ran, and a category an editor attached to the item is
  // better provenance than a search hit anyway.
  const cat = claims?.P373?.[0]?.mainsnak?.datavalue?.value ?? null;
  if (cat) {
    const members = await route("category", () => api("commons.wikimedia.org", {
      action: "query", list: "categorymembers", cmtitle: `Category:${cat}`,
      cmtype: "file", cmlimit: "20",
    }));
    for (const m of members?.query?.categorymembers ?? []) {
      if (/\.(svg|ogg|webm|ogv|pdf)$/i.test(m.title)) continue;
      found.push({ file: m.title, route: "commons category", strict: false });
    }
  }

  // 6. Files geotagged within 800m of the subject, from the article's coordinates
  // or Wikidata P625. Greater Manchester is covered densely by Geograph, whose
  // photographs are CC BY-SA 2.0 and carry a grid reference, so a school, temple
  // or community centre usually has one even when nobody has written a Commons
  // category for it. The radius buys recall and strict depicts() pays for it:
  // "Canon Slade School playing field" is taken and the twenty street scenes
  // around it are refused, by name, because every word of the label must appear.
  const coord = first?.coordinates?.[0]
    ?? claims?.P625?.[0]?.mainsnak?.datavalue?.value
    ?? COORDS[slug]
    ?? null;
  const lat = coord?.lat ?? coord?.latitude ?? null;
  const lon = coord?.lon ?? coord?.longitude ?? null;
  if (lat != null && lon != null) {
    const near = await route("geosearch", () => api("commons.wikimedia.org", {
      action: "query", list: "geosearch", gsnamespace: "6",
      gscoord: `${lat}|${lon}`, gsradius: "800", gslimit: "50",
    }));
    for (const g of near?.query?.geosearch ?? []) {
      if (/\.(svg|ogg|webm|ogv|pdf)$/i.test(g.title)) continue;
      found.push({ file: g.title, route: "geotagged nearby", strict: true });
    }
  }

  // 5. Commons search, the only route that can return another subject entirely, and
  // the only one that depends on a search cluster that is often too busy to answer.
  if (NO_SEARCH) { searchFailed = "search route not run"; return dedupe(found); }
  const search = await route("search", () => api("commons.wikimedia.org", {
    action: "query", list: "search", srnamespace: "6", srlimit: "12", srsearch: label,
  }));
  if (search === null) searchFailed = routeFaults.at(-1) ?? "search failed";
  for (const s of search?.query?.search ?? []) {
    if (/\.(svg|ogg|webm|ogv|pdf)$/i.test(s.title)) continue;
    found.push({ file: s.title, route: "commons search", strict: true });
  }

  return dedupe(found);
}

// Keep the best-provenance route for a file that several routes returned.
function dedupe(found) {
  const seen = new Map();
  for (const f of found) if (!seen.has(normalise(f.file))) seen.set(normalise(f.file), f);
  return [...seen.values()];
}

let placed = 0;
let none = 0;
for (const [i, target] of targets.entries()) {
  // An entry is only final when it found an image or ruled one out with every
  // route answering. An error, or a search that was too busy, is retried on the
  // next run instead of being frozen as "no image exists".
  const held = out[target.slug];
  if (held && (held.url || (held.none && !held.searchFailed && !held.routeFaults))) continue;
  try {
    const cands = await candidatesFor(target);
    const metas = await fileMeta(cands.map((c) => c.file));
    const byFile = new Map(metas.map((m) => [m.file, m]));
    let chosen = null;
    // Why each candidate was turned away, so "no image exists" can be told apart
    // from "every image was refused by one rule of mine".
    const refused = [];
    // Candidates a suggest-only route offered: kept so the work is not lost and an
    // editor can look, never written as the entry's image.
    const suggested = [];
    for (const c of cands) {
      const m = byFile.get(normalise(c.file));
      if (!m) { refused.push({ file: normalise(c.file), why: "no metadata", route: c.route }); continue; }
      const fits = depicts(target.label, m.file, `${m.description ?? ""} ${m.objectName ?? ""}`, c.strict);
      const licence = freeLicence(m);
      if (!licence) { refused.push({ file: m.file, why: `licence ${m.licence || m.licenceName || "unknown"}`, route: c.route, depicts: fits }); continue; }
      if (!m.url || (m.width ?? 0) < 400) { refused.push({ file: m.file, why: "too small", route: c.route, depicts: fits }); continue; }
      if (!fits) { refused.push({ file: m.file, why: "not the subject", route: c.route }); continue; }
      // A filename does not carry identity. See image-routes.mjs for the
      // measurement: the Commons search route produced about ten wrong subjects
      // in fifteen matches, so it suggests and an editor decides.
      if (!publishableRoute(c.route, ALLOW_SEARCH_ROUTE)) {
        suggested.push({ file: m.file, route: c.route, url: m.url, licenceLabel: licence,
          description: m.description ?? null, why: "this route suggests, it does not publish" });
        continue;
      }
      chosen = { ...m, route: c.route, licenceLabel: licence };
      break;
    }
    if (chosen) { out[target.slug] = { ...target, ...chosen }; placed += 1; }
    // routeFaults is why this matters: a node whose geosearch or Wikidata call
    // failed has not been shown to lack a free image, so it is NOT final and the
    // held-entry check above sends it round again on the next run.
    else {
      out[target.slug] = {
        ...target, none: true, tried: cands.length, refused,
        ...(suggested.length ? { suggested } : {}),
        ...(searchFailed ? { searchFailed } : {}),
        ...(routeFaults.length ? { routeFaults: [...routeFaults] } : {}),
      };
      none += 1;
    }
  } catch (error) {
    out[target.slug] = { ...target, error: String(error.message).slice(0, 140) };
  }
  writeFileSync(OUT, JSON.stringify(out, null, 1));
  if ((i + 1) % 10 === 0) console.log(`  ${i + 1}/${targets.length} (${placed} found, ${none} none)`);
}

const rows = Object.values(out);
console.log(`${rows.length} nodes checked: ${rows.filter((r) => r.url).length} with a publishable image, ${rows.filter((r) => r.none).length} with none, ${rows.filter((r) => r.error).length} errors`);
const byRoute = {};
for (const r of rows.filter((x) => x.url)) byRoute[r.route] = (byRoute[r.route] ?? 0) + 1;
console.log("by route:", JSON.stringify(byRoute));
console.log(`wrote ${OUT}`);
