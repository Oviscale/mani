// Commons metadata for the LEAD image of each article, which the expand pass does
// not reliably hold.
//
// Why this exists: build-manifests.mjs was picking a node's picture from
// `prop=images`, which returns an article's files in ALPHABETICAL order, not lead
// first. Measured on 30 December 2026 that gave Beetham Tower a photograph of Angel
// Square, Alex Ferguson a shot captioned "17.10.2010 Gira Europa", Anthony Burgess a
// building in Monaco, David Beckham a Paddington Bear statue and Brian Cox the Crab
// Nebula: 151 of 192 picks were not the article's lead image.
//
// The lead image comes from `prop=pageimages&piprop=original|name&pilicense=free`,
// which fetch-sources.mjs already stored as `imageFile`. But an infobox image is
// often a cropped variant that appears in no `prop=images` list for the article, so
// 39 of the 160 lead images had no licence, checksum or credit cached. This pass
// fetches exactly those, so a lead image is published with its own provenance or not
// at all.
//
//   node fetch-lead-images.mjs <sources.json> <expanded.json> <out.json>
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const [SOURCES, EXPANDED, OUT] = process.argv.slice(2);
const UA = "ManiGraph/1.0 (grounded knowledge-graph hydration; https://mani.oviscale.com)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const plain = (value) => (value?.value ?? "").replace(/<[^>]*>/g, "").trim() || null;
// Commons returns titles with spaces; pageimages returns the same file with
// underscores. Keying on the underscored form matched nothing at all.
const normalise = (file) => String(file).replace(/_/g, " ").trim();

async function api(params) {
  const url = `https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (response.ok) return response.json();
    if (response.status === 429 || response.status >= 500) { await sleep(2000 * 2 ** attempt); continue; }
    if (response.status === 404) return null;
    throw new Error(`HTTP ${response.status} ${url}`);
  }
  throw new Error(`gave up after retries: ${url}`);
}

const sources = JSON.parse(readFileSync(SOURCES, "utf8"));
const expanded = JSON.parse(readFileSync(EXPANDED, "utf8"));
const out = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : {};

const wanted = [...new Set(
  sources.filter((s) => s.imageFile).map((s) => normalise(s.imageFile)),
)].filter((title) => !expanded.files?.[title] && !(title in out));

console.log(`${wanted.length} lead images to fetch`);
const chunk = (xs, n) => xs.reduce((a, x, i) => (i % n ? a[a.length - 1].push(x) : a.push([x]), a), []);

for (const [index, batch] of chunk(wanted, 20).entries()) {
  const payload = await api({
    action: "query", prop: "imageinfo", iiprop: "url|sha1|extmetadata|mime|size",
    titles: batch.join("|"), redirects: "1",
  });
  const byTitle = new Map((payload?.query?.pages ?? []).map((p) => [p.title, p]));
  const renamed = new Map();
  for (const n of payload?.query?.normalized ?? []) renamed.set(n.from, n.to);
  for (const r of payload?.query?.redirects ?? []) renamed.set(r.from, r.to);
  for (const asked of batch) {
    const resolved = renamed.get(asked) ?? asked;
    const page = byTitle.get(resolved) ?? byTitle.get(asked);
    const info = page?.imageinfo?.[0];
    const meta = info?.extmetadata ?? {};
    out[asked] = info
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
  writeFileSync(OUT, JSON.stringify(out, null, 1));
  console.log(`  ${Math.min((index + 1) * 20, wanted.length)}/${wanted.length}`);
  await sleep(900);
}
writeFileSync(OUT, JSON.stringify(out, null, 1));
const got = Object.values(out).filter(Boolean).length;
console.log(`${got} of ${Object.keys(out).length} lead images have Commons metadata`);
