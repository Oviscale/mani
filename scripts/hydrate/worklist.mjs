// READ ONLY. Builds the hydration worklist from production: every published node,
// its deficiencies, and the Wikipedia title it already cites.
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const { neon } = await import(pathToFileURL(process.cwd() + "/node_modules/@neondatabase/serverless/index.mjs").href);
const sql = neon(process.env.DATABASE_URL);
const OUT = process.argv[2];

const rows = await sql`
  select slug, label, type, category, summary, source, content_location,
         references_json, media_url, recorded_at, hydrated_at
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
  return {
    slug: r.slug, label: r.label, type: r.type, category: r.category,
    title,
    recorded_at: r.recorded_at, hydrated_at: r.hydrated_at,
    need: {
      image: !r.media_url,
      citation: !/\[\d+\]/.test(r.summary ?? ""),
      refs: refs.length <= 1,
      length: len < 600,
    },
    current: { len, refCount: refs.length, hasImage: Boolean(r.media_url) },
  };
});

const needy = work.filter((w) => Object.values(w.need).some(Boolean));
const withTitle = needy.filter((w) => w.title);
writeFileSync(OUT, JSON.stringify(work, null, 1));

const week = new Date(Date.now() - 7 * 864e5);
const fresh = work.filter((w) => new Date(w.recorded_at) >= week);
console.log(`published ${work.length}; needing work ${needy.length}; of those with a Wikipedia title ${withTitle.length}`);
console.log(`created in the last 7 days: ${fresh.length}; of those needing work: ${fresh.filter((w) => Object.values(w.need).some(Boolean)).length}`);
console.log(`no Wikipedia title at all: ${needy.filter((w) => !w.title).length}`);
for (const w of needy.filter((w) => !w.title).slice(0, 15)) console.log(`  - ${w.slug} (${w.category})`);
console.log(`\nwrote ${OUT}`);
