// Repairs alt text and captions on galleries that are ALREADY live.
//
// The manifest gate (isMarkupNotProse / stripWikitext in image-gates.mjs) stops
// MediaWiki template CSS reaching a new gallery, but three images on
// /node/manchester-town-hall had already shipped with it as both their alt text
// and their caption, and hydrate.ts refuses to rewrite a gallery of more than
// one image. So this writes the column directly, and only the text in it.
//
// Stripping the markup is not enough on its own: all three stripped down to
// "TOWN HALL", which is clean, nine characters long, and identical across three
// different rooms. The file's own Commons title is what tells them apart, and it
// is the uploader's own description of the file, not something invented here.
//
//   node scripts/hydrate/clean-gallery-text.mjs            # report only
//   node scripts/hydrate/clean-gallery-text.mjs --apply    # write the column
import { isMarkupNotProse } from "./image-gates.mjs";

/** The file's own Commons title: underscores out, extension off, percent-escapes decoded. */
export function titleFromUrl(url) {
  if (typeof url !== "string" || url.trim() === "") return "";
  const last = url.split("?")[0].split("#")[0].split("/").pop() ?? "";
  if (!last.includes(".")) return "";
  let name = last.slice(0, last.lastIndexOf("."));
  try { name = decodeURIComponent(name); } catch { /* keep the raw name */ }
  return name.replace(/_/g, " ").trim();
}

const asList = (v) => {
  if (typeof v === "string") { try { return JSON.parse(v) ?? []; } catch { return []; } }
  return Array.isArray(v) ? v : [];
};

/** A gallery with its contaminated text replaced, plus what changed and what could not be saved. */
export function cleanGallery(gallery) {
  const out = [];
  const dropped = [];
  let changed = 0;
  for (const image of asList(gallery)) {
    const bad = ["alt", "caption"].filter((f) => typeof image?.[f] === "string" && isMarkupNotProse(image[f]));
    if (bad.length === 0) { out.push(image); continue; }
    const title = titleFromUrl(image?.url);
    if (title.length < 6 || isMarkupNotProse(title)) { dropped.push(image?.url); continue; }
    const fixed = { ...image };
    for (const f of bad) { fixed[f] = title; changed++; }
    out.push(fixed);
  }
  return { gallery: out, changed, dropped };
}
