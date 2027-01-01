// READ ONLY. Builds the hydration worklist from production: every published node,
// its deficiencies, and the Wikipedia title it already cites.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { anyNeed, needFor } from "./worklist-need.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const { gradeHydration } = await import(pathToFileURL(path.join(here, "..", "..", "src", "lib", "content", "hydration-grade.ts")).href);
// Doppler holds DATABASE_URL_UNPOOLED and not DATABASE_URL, so a script that
// reads DATABASE_URL alone connects to nothing.
const { neon } = await import("@neondatabase/serverless");
const sql = neon(process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL);
const OUT = process.argv[2];

const rows = await sql`
  select slug, label, type, category, summary, source, content_location,
         references_json, media_url, gallery, facts, recorded_at, hydrated_at
    from entities
   where superseded_at is null and status = 'published'
   order by slug`;

const titleFrom = (u) => {
  const m = /^https?:\/\/en\.wikipedia\.org\/wiki\/([^?#]+)$/.exec(u ?? "");
  return m ? decodeURIComponent(m[1]).replace(/_/g, " ") : null;
};

const work = rows.map((r) => {
  const refs = Array.isArray(r.references_json) ? r.references_json : [];
  const title = titleFrom(r.source) ?? refs.map((x) => titleFrom(x?.url)).find(Boolean) ?? null;
  const len = (r.summary ?? "").length;
  const asList = (v) => (typeof v === "string" ? JSON.parse(v) : v) ?? [];
  const gallery = asList(r.gallery);
  const images = Array.isArray(gallery) && gallery.length > 0 ? gallery.length : (r.media_url ? 1 : 0);
  const grade = gradeHydration({
    slug: r.slug, summary: r.summary, references: refs, images,
    facts: asList(r.facts).length,
  });
  const need = needFor(grade);
  const needLayer2 = needFor(grade, 2);
  return {
    slug: r.slug, label: r.label, type: r.type, category: r.category,
    title,
    recorded_at: r.recorded_at, hydrated_at: r.hydrated_at,
    // Derived from the grade, never restated here. The four predicates this
    // replaced - `refs.length <= 1` and `len < 600` among them - bore no
    // relation to the layer floors: rebuilding against the grade moved the needy
    // count from 264 to 253, exactly the layer-0 count. `needLayer2` carries the
    // same question against the deeper floors, because an entity already at
    // layer 1 needs nothing for layer 1 and still needs work.
    need,
    needLayer2,
    current: { len, refCount: refs.length, hasImage: Boolean(r.media_url), images, layer: grade.layer },
  };
});

const needy = work.filter((w) => anyNeed(w.need));
const withTitle = needy.filter((w) => w.title);
writeFileSync(OUT, JSON.stringify(work, null, 1));

const week = new Date(Date.now() - 7 * 864e5);
const fresh = work.filter((w) => new Date(w.recorded_at) >= week);
console.log(`published ${work.length}; needing work ${needy.length}; of those with a Wikipedia title ${withTitle.length}`);
console.log(`created in the last 7 days: ${fresh.length}; of those needing work: ${fresh.filter((w) => anyNeed(w.need)).length}`);
console.log(`no Wikipedia title at all: ${needy.filter((w) => !w.title).length}`);
for (const w of needy.filter((w) => !w.title).slice(0, 15)) console.log(`  - ${w.slug} (${w.category})`);
console.log(`\nwrote ${OUT}`);
