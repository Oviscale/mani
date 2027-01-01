// Turns a fetched, subject-matched corpus into the manifests the repository's own
// hydration scripts already read, so nothing new touches the database.
//
//   data/manifests/wiki-batch-NN.json    -> scripts/hydrate-text.mjs
//   data/manifests/images-batch-NN.json  -> scripts/hydrate-image.ts
//
// Both scripts validate again on the way in, which is the point: this file
// prepares, it does not approve. Since 30 December 2026 both also refuse to
// overwrite a richer row (src/lib/content/hydrate-overwrite.ts), so a manifest
// entry is an offer, not an instruction.
//
//   node build-manifests.mjs --sources sources.json --expanded expanded.json \
//        --lead lead-images.json --batch 30 [--prose prose.json --report report.json]
//
// With no --prose the text manifest is not written at all: the image pass is
// independent of the writing pass and does not wait on it.
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { subjectMatches, duplicateArticles } from "./subject-match.mjs";

const argv = process.argv.slice(2);
const flag = (n, d = null) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const n = String(flag("--batch", "30")).padStart(2, "0");
const root = path.resolve(process.cwd(), "data/manifests");
const today = new Date().toISOString().slice(0, 10);

const hash = (text) => createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16);

const sources = JSON.parse(readFileSync(flag("--sources"), "utf8"));
const expanded = JSON.parse(readFileSync(flag("--expanded"), "utf8"));
const lead = JSON.parse(readFileSync(flag("--lead"), "utf8"));

// The licences the media manifest validator accepts, read from FREE_LICENCES in
// src/lib/content/media-manifest.ts rather than remembered: "public-domain" is not
// one of them, "pd" is, and an id the validator does not know is a quarantined
// image rather than a published one.
//
// PUBLIC DOMAIN IS NOT MAPPED AT ALL, and the first attempt at this was worse than
// useless. It excluded "pd-us" and kept "pd-old", on the theory that one is
// US-only and the other carries across. Across all 891 fetched file records there
// is exactly ONE public-domain value pair - LicenseShortName "Public domain",
// License "pd" - so neither string ever appears and the exclusion could never
// fire. Fifteen images published as "pd" on a basis the API does not disclose;
// spot-checking six against Commons found "PD US no notice 1989" and "PD US
// expired" (United States only) and PD Sweden and PD Israel (neither of which is
// UK status). This is a UK publisher, so a public-domain claim needs its specific
// template read, and until that is fetched the picture is left out.
import {
  LICENCE, normalise, creditOf, englishPart, decodeEntities,
  isCatalogueRecord, NON_LATIN, BOILERPLATE, trimTo, cleanUrl,
} from "./image-gates.mjs";

// ---- which nodes may be hydrated from their article at all ----

// A "Picture Archive" node is a photograph OF a place, labelled with the place's
// name. It legitimately shares a subject with the place's own node, so the subject
// gate passes it, and hydrating it would publish the building's encyclopaedia entry
// and the building's lead image under a photograph's record. 16 nodes, all
// excluded here rather than in the gate, because the gate's answer is correct and
// it is the USE that is wrong.
const ARCHIVE_CATEGORY = "Picture Archive";

const reasons = new Map();
let eligible = sources.filter((s) => {
  if (!s.extract || s.extract.length < 400) { reasons.set(s.slug, "no readable article"); return false; }
  if (s.category === ARCHIVE_CATEGORY) { reasons.set(s.slug, "a photograph record, not an encyclopaedia subject"); return false; }
  if (!subjectMatches(s.label, s.resolvedTitle, s)) { reasons.set(s.slug, `article is about "${s.resolvedTitle}"`); return false; }
  return true;
});

// Two nodes left pointing at one article would be given the same text and the same
// photograph under different names. Both are dropped; neither is guessed at.
const shared = duplicateArticles(eligible);
const sharedSlugs = new Set(shared.flatMap((d) => d.slugs));
for (const slug of sharedSlugs) reasons.set(slug, "two or more nodes resolve to this one article");
eligible = eligible.filter((s) => !sharedSlugs.has(s.slug));

const images = [];
const noImage = new Map();
for (const node of eligible) {
  if (!node.imageFile) { noImage.set(node.slug, "the article has no free lead image"); continue; }
  const key = normalise(node.imageFile);
  const info = expanded.files?.[key] ?? lead[key] ?? null;
  if (!info?.url || !info.sha1) { noImage.set(node.slug, "no Commons metadata for the lead image"); continue; }
  const licence = LICENCE.get((info.licenseShort ?? "").toLowerCase().trim())
    ?? LICENCE.get((info.license ?? "").toLowerCase().trim());
  if (!licence) { noImage.set(node.slug, `licence "${info.licenseShort ?? info.license ?? "none"}" is not one the validator accepts`); continue; }
  const credit = creditOf(info);
  if (!credit) { noImage.set(node.slug, "no usable credit"); continue; }
  const description = decodeEntities(englishPart(decodeEntities((info.description ?? "").replace(/\s+/g, " ").trim())).trim());
  if (isCatalogueRecord(description)) { noImage.set(node.slug, "the description is an archive catalogue record, not a caption"); continue; }
  if (NON_LATIN.test(description)) { noImage.set(node.slug, "the description is not in a script this page reads"); continue; }
  if (BOILERPLATE.test(description)) { noImage.set(node.slug, "the description is upload boilerplate, not a caption"); continue; }
  // Alt text has to describe the picture. Where Commons gives no description there
  // is nothing honest to write, so the image is left out rather than given the
  // subject's name as a stand-in for what is in the frame.
  if (description.length < 12) { noImage.set(node.slug, "no description to use as alt text"); continue; }
  images.push({
    slug: node.slug,
    url: cleanUrl(info.url),
    source_url: info.descriptionUrl,
    alt: trimTo(description, 280),
    caption: trimTo(description, 280),
    license: licence,
    sha1: info.sha1,
    width: info.width ?? null,
    height: info.height ?? null,
    attribution: trimTo(decodeEntities(credit), 200),
    retrieval_date: today,
  });
}

writeFileSync(path.join(root, `images-batch-${n}.json`), `${JSON.stringify(images, null, 1)}\n`);
console.log(`images-batch-${n}.json  ${images.length} entries`);
console.log(`  ${sources.length} nodes fetched, ${eligible.length} eligible, ${reasons.size} not`);
const tally = (map) => [...map.values()].reduce((a, r) => (a[r.replace(/"[^"]*"/, '"..."')] = (a[r.replace(/"[^"]*"/, '"..."')] ?? 0) + 1, a), {});
console.log(`  ineligible: ${JSON.stringify(tally(reasons))}`);
console.log(`  eligible but no publishable image: ${JSON.stringify(tally(noImage))}`);

// ---- the text manifest, only when a validated prose run is supplied ----
const PROSE = flag("--prose");
if (PROSE) {
  // The control is HONOURED here, not merely run. The header of control-validate.mjs
  // claimed this check existed for an hour before it did; an adversarial pass found
  // the claim by grepping for "control-marker" and getting nothing back.
  // fileURLToPath, not .pathname: a URL pathname stays percent-encoded, so this
  // repository's own `Apps 2` arrived as `Apps%202` and existsSync reported the
  // control marker missing - which reads as "the control was never run" rather
  // than "the path is wrong", and refuses to build anything.
  const markerPath = flag("--control-marker", fileURLToPath(new URL("control-marker.json", import.meta.url)));
  const validatorPath = fileURLToPath(new URL("validate-prose.mjs", import.meta.url));
  if (!existsSync(markerPath)) throw new Error(`no control marker at ${markerPath}: run control-validate.mjs first`);
  const marker = JSON.parse(readFileSync(markerPath, "utf8"));
  const validatorNow = createHash("sha256").update(readFileSync(validatorPath), "utf8").digest("hex");
  if (!marker.pass) throw new Error(`the validator control did not pass: ${(marker.failures ?? []).join("; ")}`);
  if (marker.validator !== validatorNow) {
    throw new Error(`the control passed against a DIFFERENT validator (${String(marker.validator).slice(0, 12)} vs ${validatorNow.slice(0, 12)}); re-run control-validate.mjs`);
  }

  const prose = JSON.parse(readFileSync(PROSE, "utf8"));
  const reports = new Map(JSON.parse(readFileSync(flag("--report"), "utf8")).map((r) => [r.slug, r]));
  // The judge's verdict comes from the judge's own output file, keyed by slug AND
  // bound to the hash of the body it read. Taking it from prose.json meant an entry
  // could simply arrive carrying judge: "pass".
  const judged = new Map(Object.values(JSON.parse(readFileSync(flag("--judge"), "utf8"))).map((j) => [j.slug, j]));
  const eligibleSlugs = new Set(eligible.map((s) => s.slug));
  const passed = prose.filter((p) => {
    const r = reports.get(p.slug);
    return p.body && eligibleSlugs.has(p.slug) && r && r.bodyHash === hash(p.body)
      && r.layerIgnoringImages === 1 && r.ungrounded === 0 && r.inventedYears === 0
      && r.uncitedSentences === 0 && r.bannedPhrases.length === 0 && r.markersOutOfRange === 0
      && judged.get(p.slug)?.verdict === "pass"
      && judged.get(p.slug)?.bodyHash === hash(p.body);
  });
  const wiki = passed.map((p) => ({
    slug: p.slug,
    summary: p.body,
    references: p.references.map((r) => ({
      kind: r.kind, title: r.title, url: r.url, publisher: r.publisher, accessed: r.accessed,
    })),
  }));
  writeFileSync(path.join(root, `wiki-batch-${n}.json`), `${JSON.stringify(wiki, null, 1)}\n`);
  console.log(`wiki-batch-${n}.json    ${wiki.length} entries`);
  console.log(`  ${prose.filter((p) => p.body).length - passed.length} bodies held back`);
}

// The report is bound to the body it was written for. repair-prose.mjs rewrites
// prose.json IN PLACE, so without this a body edited after validation would ship on
// the previous body's verdict. `require` is not defined in an ES module, so the
// previous version of this threw the moment a text manifest was actually built -
// after the image manifest had already been written.
