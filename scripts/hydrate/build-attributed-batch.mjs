// Turns researched image records into an images-batch manifest hydrate-image.ts
// can apply.
//
//   node build-attributed-batch.mjs <batch-number> <records.json> [more.json ...]
//
// Each input record is what a source page actually yields:
//   { slug, url, source_url, attribution, license, caption, alt, note? }
// and `license` is written the way the page writes it - "CC BY-SA 4.0",
// "Public domain", "attributed". licenceId() maps that to the machine id the
// validator matches, and a licence it does not recognise is REFUSED here rather
// than passed on to fail later with a reason naming a licence nobody declared.
//
// The checksum is the reason this script fetches at all: the validator requires
// one so the file can be verified, and a checksum can only come from the bytes.
// The house web-fetch.mjs is for page CONTENT with tier fallback and returns text,
// not the raw bytes a hash needs, so the image itself is fetched directly - one
// request per host per second, with a generic client name and no user detail in
// the request.
//
// Nothing here writes to the database. It writes one manifest file; applying it
// is hydrate-image.ts, which re-validates every record through the same shared
// validator before any write.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { licenceId } from "./licence-id.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST_DIR = path.resolve(here, "..", "..", "data", "manifests");

const argv = process.argv.slice(2);
const BATCH = argv[0];
const INPUTS = argv.slice(1).filter((a) => !a.startsWith("--"));
if (!BATCH || INPUTS.length === 0) {
  throw new Error("usage: build-attributed-batch.mjs <batch-number> <records.json> [more.json ...]");
}

const today = new Date().toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lastHit = new Map();

/** One request per host per second, measured per host rather than globally. */
async function politely(url) {
  const host = new URL(url).hostname;
  const wait = (lastHit.get(host) ?? 0) + 1000 - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit.set(host, Date.now());
  return fetch(url, { headers: { "user-agent": "ManiImageChecksum/1.0" }, redirect: "follow" });
}

const records = [];
for (const file of INPUTS) {
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    console.log(`skipped ${file}: ${String(error.message).slice(0, 120)}`);
    continue;
  }
  if (!Array.isArray(parsed)) { console.log(`skipped ${file}: not a JSON array`); continue; }
  records.push(...parsed);
  console.log(`read ${file}: ${parsed.length} record(s)`);
}

const out = [];
const refused = [];
const seen = new Set();

for (const r of records) {
  const slug = typeof r?.slug === "string" ? r.slug.trim() : "";
  if (!slug) { refused.push({ slug: "(none)", why: "no slug" }); continue; }
  // One image per entity in a batch: a second record for the same slug would
  // overwrite the first without saying so.
  if (seen.has(slug)) { refused.push({ slug, why: "a later duplicate record for the same slug" }); continue; }

  const licence = licenceId(r?.license);
  if (!licence) { refused.push({ slug, why: `licence "${r?.license}" is not one this project publishes` }); continue; }

  const who = typeof r?.attribution === "string" ? r.attribution.trim() : "";
  if (who === "") { refused.push({ slug, why: "no attribution, and every licence here needs a named credit" }); continue; }

  const alt = typeof r?.alt === "string" ? r.alt.trim() : "";
  if (alt.length < 6) { refused.push({ slug, why: "alt text is missing or shorter than 6 characters" }); continue; }

  let sha1 = null;
  let bytes = 0;
  try {
    const res = await politely(r.url);
    if (!res.ok) { refused.push({ slug, why: `image fetch returned HTTP ${res.status}` }); continue; }
    const type = String(res.headers.get("content-type") ?? "");
    if (!/^image\//i.test(type)) { refused.push({ slug, why: `url served "${type || "no content-type"}", not an image` }); continue; }
    const buf = Buffer.from(await res.arrayBuffer());
    bytes = buf.byteLength;
    if (bytes === 0) { refused.push({ slug, why: "image fetch returned no bytes" }); continue; }
    sha1 = createHash("sha1").update(buf).digest("hex");
  } catch (error) {
    refused.push({ slug, why: `image fetch failed: ${String(error.message).slice(0, 100)}` });
    continue;
  }

  seen.add(slug);
  out.push({
    slug,
    url: r.url,
    source_url: r.source_url,
    alt,
    caption: typeof r?.caption === "string" && r.caption.trim() !== "" ? r.caption.trim() : alt,
    license: licence,
    sha1,
    attribution: who,
    retrieval_date: today,
  });
  console.log(`  ${slug}: ${licence}, ${bytes} bytes, sha1 ${sha1.slice(0, 12)}`);
}

const target = path.join(MANIFEST_DIR, `images-batch-${BATCH}.json`);
writeFileSync(target, JSON.stringify(out, null, 1));
console.log(`\nwrote ${target}: ${out.length} entr(ies), ${refused.length} refused`);
for (const x of refused) console.log(`  refused ${x.slug}: ${x.why}`);
