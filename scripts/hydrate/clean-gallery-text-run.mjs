// Runner for clean-gallery-text.mjs. Kept apart from the module so importing the
// pure functions in a test never opens a database connection.
//
//   doppler run -- npx tsx scripts/hydrate/clean-gallery-text-run.mjs [--apply]
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cleanGallery } from "./clean-gallery-text.mjs";

process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
// Resolved from this module, not the working directory: a hydrate script run
// from a scratch folder otherwise imports nothing and reports zero rows.
const here = path.dirname(fileURLToPath(import.meta.url));
const { query } = await import(pathToFileURL(path.join(here, "..", "..", "src", "lib", "db", "client.ts")).href);

const apply = process.argv.includes("--apply");
const res = await query(
  "select slug, gallery from entities where superseded_at is null and status = 'published' and gallery is not null",
);
const rows = res.rows ?? res;
const touched = [];
for (const row of rows) {
  const { gallery, changed, dropped } = cleanGallery(row.gallery);
  if (changed === 0 && dropped.length === 0) continue;
  touched.push({ slug: row.slug, changed, dropped: dropped.length, images: gallery.length });
  if (apply) {
    await query("update entities set gallery = $2, hydrated_at = now() where slug = $1 and superseded_at is null and status = 'published'", [row.slug, JSON.stringify(gallery)]);
  }
}
console.log(JSON.stringify({ scanned: rows.length, touched, apply }));
