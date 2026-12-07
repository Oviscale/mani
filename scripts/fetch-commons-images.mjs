// Fetches FREE lead images for named Wikipedia subjects from the Wikimedia APIs and
// writes a data/manifests/images-batch-*.json for scripts/hydrate-image.ts to validate
// and apply. Uses `page_image_free` so only free-licence lead images are considered;
// a non-free crest/logo yields nothing (skipped), never a fabricated or mislabelled
// image. Every candidate is grounded in the subject's OWN Wikipedia page.
//
// Usage: node scripts/fetch-commons-images.mjs <out-batch-number>
//   e.g. node scripts/fetch-commons-images.mjs 11  -> data/manifests/images-batch-11.json
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const flag = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const firstNum = argv.find((a) => /^\d+$/.test(a));
const OUT_N = (firstNum ?? "11").padStart(2, "0");
const OUT = path.resolve(here, `../data/manifests/images-batch-${OUT_N}.json`);
const TODAY = "2026-12-07";
const UA = "ManiGraph/1.0 (grounded knowledge-graph image hydration; contact via repo)";

// slug -> Wikipedia article title. ONLY subjects whose own page is about that node.
const ALLOW = {
  // people with own biography page
  "bernard-lovell": "Bernard Lovell",
  "freddie-williams": "Frederic C. Williams",
  "james-chadwick": "James Chadwick",
  "tom-kilburn": "Tom Kilburn",
  "w-arthur-lewis": "W. Arthur Lewis",
  "kayo-chingonyi": "Kayo Chingonyi",
  "ayub-khan-din": "Ayub Khan-Din",
  "qasim-akhtar": "Qasim Akhtar",
  "roxy-shahidi": "Roxy Shahidi",
  "anwar-ditta": "Anwar Ditta",
  "louise-da-cocodia": "Louise Da-Cocodia",
  "alan-tottoh": "Alan Tottoh",
  "eric-noi": "Eric Noi",
  "stephi-douglas": "Stephi Douglas",
  "gyani-sundar-singh-sagar": "Gyani Sundar Singh Sagar",
  "kath-locke": "Kath Locke",
  "elouise-edwards": "Elouise Edwards",
  // schools / orgs / places with own page (free building photo possible)
  "canon-slade-school": "Canon Slade School",
  "sale-grammar-school": "Sale Grammar School",
  "stretford-grammar-school": "Stretford Grammar School",
  "thornleigh-salesian-college": "Thornleigh Salesian College",
  "university-of-bolton": "University of Bolton",
  "urmston-grammar": "Urmston Grammar School",
  "esea-contemporary": "Esea contemporary",
  "national-black-arts-alliance": "National Black Arts Alliance",
  // artefact
  "ferranti-mark-1": "Ferranti Mark 1",
  // football clubs (own page; page_image_free skips non-free crests, keeps free stadium photos)
  "altrincham-fc": "Altrincham F.C.",
  "ashton-united": "Ashton United F.C.",
  "hyde-united": "Hyde United F.C.",
  "salford-city": "Salford City F.C.",
  // events with own page (free photo possible)
  "1981-moss-side-riot": "1981 Moss Side riot",
  "madchester": "Madchester",
};

// encodeURIComponent leaves ' ( ) ! * ~ unescaped; the media validator rejects those in
// a URL. Percent-encode them too so the Commons file-page source_url is HTML-safe.
const encodeCommons = (s) => encodeURIComponent(s).replace(/['()!*~]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stripHtml = (s) => (s || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

async function getJson(url) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": UA, "Accept": "application/json" } });
    if (res.ok) return res.json();
    if (res.status === 429 || res.status === 503) {
      const wait = 4000 * Math.pow(2, attempt); // 4s,8s,16s,32s,64s
      await sleep(wait);
      continue;
    }
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  throw new Error(`HTTP 429 after retries for ${url}`);
}

// Map a Commons licence (machine id from extmetadata.License OR human LicenseShortName)
// to a validator licence id. Returns null for anything not free/recognised.
function mapLicence(lic) {
  if (!lic) return null;
  // normalise: lowercase, collapse "cc by-sa 4.0"/"cc-by-sa-4.0" to "cc-by-sa-4.0"
  let v = String(lic).toLowerCase().trim().replace(/\s+/g, "-").replace(/-+/g, "-");
  const known = ["cc-by-sa-4.0", "cc-by-sa-3.0-de", "cc-by-sa-3.0", "cc-by-sa-2.0",
    "cc-by-4.0", "cc-by-3.0", "cc-by-2.0", "cc0-1.0", "cc0"];
  for (const k of known) if (v === k || v.startsWith(k + ",") || v.startsWith(k + "-")) {
    return k === "cc0-1.0" ? "cc0" : k;
  }
  if (v.startsWith("cc-by-sa-3.0")) return "cc-by-sa-3.0";
  if (v.startsWith("cc-by-sa-2.0")) return "cc-by-sa-2.0";
  if (v.startsWith("cc-by-4.0")) return "cc-by-4.0";
  if (/public-?domain|^pd$|^pd-|^cc-pd/.test(v)) return "pd";
  if (/^cc0/.test(v)) return "cc0";
  return null;
}

async function freeLeadFile(title) {
  const url = `https://en.wikipedia.org/w/api.php?action=query&format=json&prop=pageprops&titles=${encodeURIComponent(title)}&ppprop=page_image_free`;
  const j = await getJson(url);
  const pages = j.query?.pages ?? {};
  const page = Object.values(pages)[0];
  const file = page?.pageprops?.page_image_free;
  return file ? `File:${file}` : null;
}

// Fallback source: the subject's Wikidata "image" (P18) claim. Wikidata is a credible,
// curated, free source; P18 is the community-chosen main image OF that subject, and it
// always resolves to a Commons file (upload.wikimedia.org), so it stays inside the
// img-src CSP and goes through the SAME licence/host/checksum validation. Grounded on
// the subject's own Wikipedia page -> its own Wikidata item, never a guessed title.
async function wikidataImageFile(title) {
  const propsUrl = `https://en.wikipedia.org/w/api.php?action=query&format=json&prop=pageprops&ppprop=wikibase_item&titles=${encodeURIComponent(title)}`;
  const pj = await getJson(propsUrl);
  const qid = Object.values(pj.query?.pages ?? {})[0]?.pageprops?.wikibase_item;
  if (!qid) return null;
  await sleep(1200);
  const wdUrl = `https://www.wikidata.org/w/api.php?action=wbgetclaims&format=json&property=P18&entity=${encodeURIComponent(qid)}`;
  const wj = await getJson(wdUrl);
  const name = wj.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
  return name ? `File:${name}` : null;
}

async function commonsInfo(fileTitle) {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|sha1|extmetadata&titles=${encodeURIComponent(fileTitle)}`;
  const j = await getJson(url);
  const pages = j.query?.pages ?? {};
  const page = Object.values(pages)[0];
  const ii = page?.imageinfo?.[0];
  if (!ii) return null;
  const em = ii.extmetadata ?? {};
  const license = mapLicence(em.License?.value) ?? mapLicence(em.LicenseShortName?.value);
  // Commons imageinfo now appends UTM tracking params to ii.url; the media validator
  // (rightly) requires a canonical upload.wikimedia.org URL with no query/fragment.
  let canonicalUrl = ii.url;
  try { const u = new URL(ii.url); u.search = ""; u.hash = ""; canonicalUrl = u.toString(); } catch { /* leave as-is */ }
  return {
    url: canonicalUrl,
    sha1: ii.sha1,
    license,
    rawLicense: em.License?.value ?? em.LicenseShortName?.value ?? null,
    artist: stripHtml(em.Artist?.value),
    desc: stripHtml(em.ImageDescription?.value),
    objectName: stripHtml(em.ObjectName?.value),
  };
}

async function main() {
  // Default to the curated inline ALLOW; --allow <file> supplies a generated map whose
  // titles have ALREADY been verified to match their node (label<->title overlap check).
  const allowFile = flag("--allow");
  const SUBJECTS = allowFile ? JSON.parse(readFileSync(path.resolve(allowFile), "utf8")) : ALLOW;
  const out = [];
  const report = [];
  for (const [slug, title] of Object.entries(SUBJECTS)) {
    try {
      let file = await freeLeadFile(title);
      let via = "page_image_free";
      await sleep(2500); // 1 req/host/sec
      if (!file) {
        file = await wikidataImageFile(title);
        via = "wikidata_p18";
        await sleep(2500);
      }
      if (!file) { report.push({ slug, result: "no free lead image or P18" }); continue; }
      const info = await commonsInfo(file);
      await sleep(2500);
      if (!info || !info.url) { report.push({ slug, result: "no imageinfo", file }); continue; }
      if (!/^https:\/\/upload\.wikimedia\.org\//.test(info.url)) { report.push({ slug, result: "non-commons url", url: info.url }); continue; }
      if (!info.license) { report.push({ slug, result: "unmapped licence", rawLicense: info.rawLicense, file }); continue; }
      const needsAttr = info.license !== "pd" && info.license !== "cc0";
      const attribution = info.artist || null;
      if (needsAttr && !attribution) { report.push({ slug, result: "licence needs attribution but none captured", file }); continue; }
      const caption = title;
      const alt = info.desc && info.desc.length <= 280 ? info.desc : `Image of ${title} from Wikimedia Commons`;
      out.push({
        slug,
        url: info.url,
        source_url: `https://commons.wikimedia.org/wiki/${encodeCommons(file)}`,
        alt,
        caption,
        license: info.license,
        sha1: info.sha1,
        retrieval_date: TODAY,
        attribution: needsAttr ? attribution : undefined,
      });
      report.push({ slug, result: "CANDIDATE", license: info.license, file, via });
    } catch (e) {
      report.push({ slug, result: "error", error: String(e).slice(0, 120) });
    }
  }
  writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
  console.log(JSON.stringify({ out: OUT, candidates: out.length, report }, null, 1));
}
main().catch((e) => { console.error(e); process.exit(1); });
