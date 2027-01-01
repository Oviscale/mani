// Resolve the intrinsic pixel size of every published lead image and store it.
//
// The hero crops to fill roughly 1440x560 CSS pixels. Commons UPSCALES a thumbnail
// on request rather than refusing - a 149x302 original comes back as a real
// 1920x3892 JPEG of 587,103 bytes - so an original smaller than that box is served
// as half a megabyte of interpolation.
// src/lib/media/hero-fit.ts shows such an image whole instead, but it can only do
// that if the size is known - hence these two columns (migration 009).
//
// The Commons API normalises underscores in a file title to spaces and reports the
// change in query.normalized. Keying the response on the underscored form we sent
// resolved 12 of 204 on the first attempt; normalising BOTH sides resolved 203.
// That 94% miss rate is the only reason the bug was caught, so the normalisation
// is load-bearing, not cosmetic.
//
//   doppler run --project oviscale-platform --config dev --silent -- \
//     node scripts/hydrate/fetch-media-dimensions.mjs [--dry-run]
import { neon } from "@neondatabase/serverless";

const UA = "ManchesterMarkTwo/1.0 (https://mani.oviscale.com; hydration)";
const DRY = process.argv.includes("--dry-run");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const normalise = (file) => String(file).replace(/_/g, " ").trim();
const chunk = (xs, n) => xs.reduce((a, x, i) => (i % n ? a[a.length - 1].push(x) : a.push([x]), a), []);

/** The Commons file title a stored media URL points at, or null if it is not a Commons file. */
export function commonsTitle(url) {
  const m = /upload\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/]+)/.exec(String(url ?? ""));
  if (!m) return null;
  return `File:${normalise(decodeURIComponent(m[1]))}`;
}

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

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop())) {
  const sql = neon(process.env.DATABASE_URL_UNPOOLED);
  const rows = await sql`
    select slug, media_url from entities
    where superseded_at is null and status = 'published'
      and media_url is not null and media_state = 'approved'
    order by slug`;

  const byTitle = new Map();
  for (const r of rows) {
    const title = commonsTitle(r.media_url);
    if (!title) continue;
    if (!byTitle.has(title)) byTitle.set(title, []);
    byTitle.get(title).push(r.slug);
  }
  console.log(`${rows.length} approved images, ${byTitle.size} distinct Commons files`);

  const sizes = new Map();
  for (const [i, batch] of chunk([...byTitle.keys()], 40).entries()) {
    const payload = await api({
      action: "query", prop: "imageinfo", iiprop: "size",
      titles: batch.join("|"), redirects: "1",
    });
    // Both sides normalised: the API answers under the title IT chose.
    const renamed = new Map();
    for (const n of payload?.query?.normalized ?? []) renamed.set(normalise(n.to), normalise(n.from));
    for (const r of payload?.query?.redirects ?? []) renamed.set(normalise(r.to), normalise(r.from));
    for (const page of payload?.query?.pages ?? []) {
      const info = page.imageinfo?.[0];
      if (!info?.width || !info?.height) continue;
      const answered = normalise(page.title);
      for (const key of [answered, renamed.get(answered)].filter(Boolean)) sizes.set(key, { w: info.width, h: info.height });
    }
    console.log(`  batch ${i + 1}: ${sizes.size} resolved so far`);
    await sleep(1000);
  }

  const updates = [];
  const unresolved = [];
  for (const [title, slugs] of byTitle) {
    const size = sizes.get(title);
    if (!size) { unresolved.push(...slugs); continue; }
    for (const slug of slugs) updates.push({ slug, ...size });
  }
  console.log(`${updates.length} entries resolved, ${unresolved.length} unresolved: ${unresolved.join(" ") || "none"}`);

  if (DRY) { console.log("--dry-run: nothing written"); process.exit(0); }
  let written = 0;
  for (const u of updates) {
    await sql`update entities set media_width = ${u.w}, media_height = ${u.h}
              where slug = ${u.slug} and superseded_at is null and status = 'published'`;
    written += 1;
  }
  console.log(`wrote ${written} rows`);
}
