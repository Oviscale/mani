// Builds a gallery manifest from the cached corpus, for scripts/hydrate.ts.
//
//   node scripts/hydrate/build-gallery.mjs --expanded expanded.json --live live.json \
//        --leads images-batch-31.json[,...] [--sources sources.json] \
//        --out data/manifests/wiki-batch-gallery.json --report report.json
//
// live.json is the published rows NOW: [{slug, label, category, summary,
// references_json, media_url, gallery}]. It is required because hydrate.ts
// writes summary, references and gallery together and promotes gallery[0] to
// media_url, and that path has no overwrite guard. So the live text is carried
// through unchanged, the live lead goes first, and a row whose lead cannot be
// rebuilt from --leads is held back. Take the snapshot immediately before
// applying. Never send the output through hydrate-image.ts.
//
// Nothing here fetches, and nothing here approves: hydrate.ts validates again.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  LICENCE, creditOf, englishPart, decodeEntities,
  isCatalogueRecord, NON_LATIN, BOILERPLATE, trimTo, cleanUrl, isMarkupNotProse, stripWikitext,
} from "./image-gates.mjs";
import { publishableRoute } from "./image-routes.mjs";
import { contentTokens, subjectMatches, duplicateArticles } from "./subject-match.mjs";
import { validateManifest } from "../../src/lib/content/media-manifest.ts";

const normalise = (f) => String(f).replace(/^File:/i, "").replace(/_/g, " ").trim();

// A re-implementation of depicts() in find-images.mjs, which runs on import and
// so cannot be imported. build-gallery.test.ts compares the two on one fixture.
const STOP = new Set(["the", "a", "an", "of", "and", "in", "on", "at", "for", "to", "de", "la", "le"]);
export function depicts(label, file, description, strict) {
  const want = contentTokens(String(label)).filter((w) => !STOP.has(w) && w.length > 2);
  if (want.length === 0) return false;
  const have = new Set(contentTokens(`${normalise(file)} ${description ?? ""}`));
  const hits = want.filter((w) => have.has(w)).length;
  if (strict && want.length < 2) return false;
  return strict ? hits === want.length : hits >= Math.max(1, Math.ceil(want.length * 2 / 3));
}

// The same two exclusions find-images.mjs applies to an article's file list.
const NOT_A_PHOTO = /\.(svg|ogg|webm|ogv|pdf)$/i;
const FURNITURE = /^File:(Commons-logo|Wiki|Edit-|Folder|Symbol|Question|Red pog|Blue pog|Flag of)/i;

/** The cached files for one node, best provenance first. No search route here. */
export function candidatesFor(node, properties) {
  const p18 = properties?.[`claims:${node?.wikidata}`]?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
  const found = [
    ...(p18 ? [{ file: `File:${p18}`, route: "wikidata P18" }] : []),
    ...(node?.files ?? []).map((file) => ({ file, route: "article image" })),
  ];
  const seen = new Set();
  return found.filter(({ file }) => {
    const key = normalise(file);
    if (seen.has(key) || NOT_A_PHOTO.test(file) || FURNITURE.test(file)) return false;
    seen.add(key);
    return true;
  });
}

// The Commons file a URL shows, so a thumbnail of the lead is still the lead.
function fileOfUrl(url) {
  const parts = cleanUrl(url).split("/");
  const name = parts.includes("thumb") ? parts.at(-2) : parts.at(-1);
  try { return normalise(decodeURIComponent(name ?? "")); } catch { return normalise(name ?? ""); }
}

/** What the media validator will say about an image, asked before hydrate.ts asks. */
const validates = (image) => validateManifest([{
  id: "candidate", subject: "candidate", category: "Places",
  image_url: image.url, source_url: image.source_url,
  checksum: image.sha1 ? { algorithm: "sha1", value: image.sha1 } : undefined,
  licence: image.license, attribution: image.attribution, caption: image.caption, alt: image.alt,
  width: image.width ?? undefined, height: image.height ?? undefined,
  retrieval_date: image.retrieval_date,
}]).approved.length === 1;

/** One cached file record as a gallery image, or the reason it is refused. */
function gate(label, file, route, info, retrievalDate) {
  if (!publishableRoute(route)) return { why: `route "${route}" suggests, it does not publish` };
  if (!info?.url || !info.sha1) return { why: "no metadata" };
  const license = LICENCE.get((info.licenseShort ?? "").toLowerCase().trim())
    ?? LICENCE.get((info.license ?? "").toLowerCase().trim());
  if (!license) return { why: "licence not accepted" };
  if ((info.width ?? 0) < 400) return { why: "too small" };
  if (!depicts(label, file, info.description, false)) return { why: "not the subject" };
  const credit = creditOf(info);
  if (!credit) return { why: "no usable credit" };
  // Strip markup BEFORE the length and shape tests. A Commons ImageDescription
  // that holds template wikitext reached production as alt text on three
  // manchester-town-hall images; it passed every test here because the tests
  // looked at language, field separators and upload phrases, never at shape.
  const raw = decodeEntities(englishPart(decodeEntities((info.description ?? "").replace(/\s+/g, " ").trim())).trim());
  const description = stripWikitext(raw);
  if (isMarkupNotProse(description)) return { why: "the description is markup, not a caption" };
  if (description.length < 12 || isCatalogueRecord(description) || NON_LATIN.test(description) || BOILERPLATE.test(description)) {
    return { why: "no usable description for alt text" };
  }
  const image = {
    url: cleanUrl(info.url),
    source_url: info.descriptionUrl,
    alt: trimTo(description, 280),
    caption: trimTo(description, 280),
    license,
    sha1: info.sha1,
    width: info.width,
    height: info.height ?? null,
    attribution: trimTo(decodeEntities(credit), 200),
    retrieval_date: retrievalDate,
  };
  return validates(image) ? { image } : { why: "the media validator quarantines it" };
}

/** The images that may be ADDED to one entity. The lead is never among them. */
export function buildGallery({ label, candidates, files, lead, retrievalDate }) {
  const gallery = [];
  const refused = [];
  const seenSha = new Set(lead?.sha1 ? [lead.sha1] : []);
  const seenFile = new Set(lead?.url ? [fileOfUrl(lead.url)] : []);
  for (const { file, route } of candidates) {
    const { image, why } = gate(label, file, route, files[file], retrievalDate);
    if (!image) { refused.push({ file, why }); continue; }
    if (seenSha.has(image.sha1) || seenFile.has(fileOfUrl(image.url))) {
      refused.push({ file, why: "duplicate of the lead or of another file" });
      continue;
    }
    seenSha.add(image.sha1);
    seenFile.add(fileOfUrl(image.url));
    gallery.push(image);
  }
  return { gallery, refused };
}

const asList = (v) => (typeof v === "string" ? JSON.parse(v) : v) ?? [];

/** The date part of a timestamp the database hands back, or null. */
const dateOf = (at) => {
  if (at instanceof Date) return at.toISOString().slice(0, 10);
  if (typeof at !== "string" || at.trim() === "") return null;
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

/**
 * One manifest entry per live row that gains an image, one report row per live
 * row whatever happens to it. `leads` maps slug to the lead's manifest record.
 */
export function buildManifest({ expanded, sources, live, leads, retrievalDate }) {
  const bySlug = new Map(sources.map((s) => [s.slug, s]));
  const titleOf = (slug) => bySlug.get(slug)?.resolvedTitle ?? expanded.nodes[slug]?.title;
  const shared = new Set(duplicateArticles(
    Object.keys(expanded.nodes).map((slug) => ({ slug, resolvedTitle: titleOf(slug) })),
  ).flatMap((d) => d.slugs));

  const manifest = [];
  const report = [];
  for (const row of live) {
    const heldUrl = (row.media_url ?? "").trim();
    const note = (status, added = 0) => report.push({
      slug: row.slug, status, added, total: (heldUrl ? 1 : 0) + added,
    });
    const node = expanded.nodes[row.slug];
    if (asList(row.gallery).some((g) => g?.url && g.url !== heldUrl)) { note("already has a gallery"); continue; }
    if (!node) { note("not in the cached corpus"); continue; }
    // The same three article gates build-manifests.mjs applies: a picture
    // record, the wrong article, or an article two nodes share.
    const source = bySlug.get(row.slug);
    if (row.category === "Picture Archive" || shared.has(row.slug)
      || !subjectMatches(row.label, titleOf(row.slug), { ...source, ...row })) {
      note("article is not about this subject");
      continue;
    }
    // The lead's full record is already in the live row: gallery[0] carries url,
    // sha1, alt, caption, license, source_url and attribution. Requiring it to
    // come from an images-batch manifest instead held back 28 rows whose lead was
    // fine - `manchester` among them, the front-page entity - and reported them
    // as "lead cannot be rebuilt" when nothing needed rebuilding. The manifest is
    // still preferred, because it is the record the validator was written
    // against; the live row is the fallback, and only when its url IS the lead.
    // The database has never stored a retrieval_date on gallery[0], and the
    // validator requires one for provenance, so the live record has to be dated
    // before it can be revalidated. The honest date is the one the row was
    // hydrated on - today would claim a fetch that did not happen.
    const fromLive = asList(row.gallery).find((g) => g?.url && g.url === heldUrl);
    const dated = fromLive
      ? {
        ...fromLive,
        // The database stores the licence LABEL; the validator only accepts the
        // machine id, so an unmapped label reads as "not a recognised free
        // licence" and the row is held back rather than published.
        license: LICENCE.get(String(fromLive.license ?? "").toLowerCase().trim()) ?? fromLive.license,
        retrieval_date: fromLive.retrieval_date ?? dateOf(row.hydrated_at) ?? retrievalDate,
      }
      : null;
    const record = leads[row.slug] ?? dated ?? null;
    const lead = record && record.url === heldUrl ? record : null;
    const { gallery } = buildGallery({
      label: row.label,
      candidates: candidatesFor(node, expanded.properties),
      files: expanded.files,
      lead: heldUrl ? { url: heldUrl, sha1: lead?.sha1 } : null,
      retrievalDate,
    });
    if (gallery.length === 0) { note("no passing file"); continue; }
    if (heldUrl && !(lead && validates(lead))) { note("lead cannot be rebuilt"); continue; }
    manifest.push({
      slug: row.slug,
      summary: row.summary,
      references: asList(row.references_json),
      gallery: lead ? [lead, ...gallery] : gallery,
    });
    note("written", gallery.length);
  }
  return { manifest, report };
}

function main() {
  const flag = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : null; };
  const read = (file) => JSON.parse(readFileSync(file, "utf8"));
  for (const name of ["--expanded", "--live", "--leads", "--out", "--report"]) {
    if (!flag(name)) throw new Error(`${name} is required`);
  }
  // Later files win, as a later batch replaced an earlier one.
  const leads = Object.fromEntries(flag("--leads").split(",").flatMap(read).map(({ slug, ...r }) => [slug, r]));
  const { manifest, report } = buildManifest({
    expanded: read(flag("--expanded")),
    sources: flag("--sources") ? read(flag("--sources")) : [],
    live: read(flag("--live")),
    leads,
    retrievalDate: new Date().toISOString().slice(0, 10),
  });
  writeFileSync(flag("--out"), `${JSON.stringify(manifest, null, 1)}\n`);
  writeFileSync(flag("--report"), `${JSON.stringify(report, null, 1)}\n`);
  const tally = report.reduce((a, r) => ({ ...a, [r.status]: (a[r.status] ?? 0) + 1 }), {});
  console.log(`${manifest.length} entries from ${report.length} live rows: ${JSON.stringify(tally)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
