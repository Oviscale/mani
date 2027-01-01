// Turns find-images.mjs output into data/manifests/images-batch-NN.json, the file
// scripts/hydrate-image.ts already reads. It prepares; it does not approve. The
// repository's own validator checks licence, host, checksum, attribution, alt and
// retrieval date again on the way in, and refuses to overwrite a richer row.
//
// Every description and licence rule comes from ./image-gates.mjs, the same module
// build-manifests.mjs uses, so the two cannot drift apart.
//
//   node build-image-manifest.mjs found-images-3.json --batch 40 [--out report.json]
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  LICENCE, normalise, creditOf, englishPart, decodeEntities,
  isCatalogueRecord, NON_LATIN, BOILERPLATE, trimTo, cleanUrl, isMarkupNotProse, stripWikitext,
} from "./image-gates.mjs";

const argv = process.argv.slice(2);
const flag = (n, d = null) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const SRC = argv[0];
const n = String(flag("--batch", "40")).padStart(2, "0");
const root = path.resolve(process.cwd(), "data/manifests");
const today = new Date().toISOString().slice(0, 10);
const UA = "ManiGraph/1.0 (grounded knowledge-graph hydration; https://mani.oviscale.com)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// sha1 and the file's description page are what the repository validator checks a
// manifest entry against, and find-images.mjs does not keep either, so they are
// fetched here from the same API, 20 titles a call.
async function provenance(files) {
  const out = new Map();
  for (let i = 0; i < files.length; i += 20) {
    const titles = files.slice(i, i + 20).map((f) => `File:${f}`).join("|");
    const url = `https://commons.wikimedia.org/w/api.php?${new URLSearchParams({
      format: "json", formatversion: "2", action: "query", titles,
      prop: "imageinfo", iiprop: "url|sha1|size",
    })}`;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const body = await (await fetch(url, { headers: { "User-Agent": UA } })).json();
      if (body?.error) {
        if (/busy|ratelimit|readonly|maxlag/i.test(body.error.code ?? "")) { await sleep(2000 * 2 ** attempt); continue; }
        throw new Error(`${body.error.code}: ${String(body.error.info ?? "").slice(0, 120)}`);
      }
      for (const p of body.query?.pages ?? []) {
        const info = p.imageinfo?.[0];
        if (info) out.set(normalise(p.title.replace(/^File:/, "")), info);
      }
      break;
    }
    await sleep(1000);
  }
  return out;
}

const rows = Object.values(JSON.parse(readFileSync(SRC, "utf8"))).filter((r) => r.url && r.file);
const info = await provenance(rows.map((r) => r.file));

const images = [];
const held = new Map();
for (const r of rows) {
  const prov = info.get(normalise(r.file));
  if (!prov?.sha1 || !prov.descriptionurl) { held.set(r.slug, "no checksum or description page on Commons"); continue; }
  const licence = LICENCE.get((r.licenceLabel ?? "").toLowerCase().trim())
    ?? LICENCE.get((r.licence ?? "").toLowerCase().trim());
  if (!licence) { held.set(r.slug, `licence "${r.licenceLabel ?? r.licence}" is not one the validator accepts`); continue; }
  const credit = creditOf(r);
  if (!credit) { held.set(r.slug, "no usable credit"); continue; }
  // "Unknown author" is a statement that nobody knows who to credit, and a CC BY
  // or CC BY-SA licence requires naming the author. Publishing it as the
  // attribution line satisfies the field and not the licence, so the image waits
  // for a real credit instead.
  if (/^(unknown|unknown author|anonymous|no author)$/i.test(credit)) { held.set(r.slug, `credit is "${credit}", which names nobody`); continue; }
  let description = decodeEntities(englishPart(decodeEntities((r.description ?? "").replace(/\s+/g, " ").trim())).trim());
  // Markup is checked first, and salvaged first: see image-gates.mjs. Three
  // images shipped with a stylesheet as their alt text on 1 January 2027.
  description = stripWikitext(description);
  if (isMarkupNotProse(description)) { held.set(r.slug, "the description is markup, not a caption"); continue; }
  if (isCatalogueRecord(description)) { held.set(r.slug, "the description is an archive catalogue record, not a caption"); continue; }
  if (NON_LATIN.test(description)) { held.set(r.slug, "the description is not in a script this page reads"); continue; }
  if (BOILERPLATE.test(description)) { held.set(r.slug, "the description is upload boilerplate, not a caption"); continue; }
  if (description.length < 12) { held.set(r.slug, "no description to use as alt text"); continue; }
  images.push({
    slug: r.slug,
    url: cleanUrl(prov.url),
    source_url: prov.descriptionurl,
    alt: trimTo(description, 280),
    caption: trimTo(description, 280),
    license: licence,
    sha1: prov.sha1,
    attribution: trimTo(decodeEntities(credit), 200),
    retrieval_date: today,
  });
}

writeFileSync(path.join(root, `images-batch-${n}.json`), `${JSON.stringify(images, null, 1)}\n`);
console.log(`images-batch-${n}.json  ${images.length} entries, ${held.size} held`);
for (const [slug, why] of held) console.log(`  held  ${slug.padEnd(34)} ${why}`);
if (flag("--out")) writeFileSync(flag("--out"), JSON.stringify({ images, held: Object.fromEntries(held) }, null, 1));
