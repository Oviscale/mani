// Seeds new entities + edges from a data/seed/expansion-*.json file. Idempotent
// (on conflict do nothing). Entities are created 'published' with an explicit slug,
// an origin tag and the default contributor (Edwin Luther). Summaries/refs/images are
// added afterwards by the hydrate scripts — this script only creates the nodes/edges.
//
//   node --env-file=.env.local scripts/seed-expansion.ts --file expansion-batch-01.json
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "@neondatabase/serverless";

const CONTRIB = "mani:contrib/edwin-luther";
const here = path.dirname(fileURLToPath(import.meta.url));

type Ent = { slug: string; label: string; type: string; category: string; location?: string; source: string };
type Edge = { src: string; rel: string; dst: string };
type SeedFile = { community: string; origin: string; entities: Ent[]; edges: Edge[] };

async function main() {
  const fileIdx = process.argv.indexOf("--file");
  const fileArg = fileIdx >= 0 ? process.argv[fileIdx + 1] : null;
  if (!fileArg) { console.error("need --file <name under data/seed>"); process.exit(1); }
  const data = JSON.parse(readFileSync(path.resolve(here, "../data/seed", fileArg), "utf8")) as SeedFile;
  const url = process.env.DATABASE_URL_UNPOOLED;
  if (!url) { console.error(JSON.stringify({ level: "error", msg: "DATABASE_URL_UNPOOLED not set" })); process.exit(1); }
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  let ents = 0, edges = 0;
  const missing: string[] = [];
  try {
    await client.query("insert into contributors (id, display_name) values ($1, 'Edwin Luther') on conflict (id) do nothing", [CONTRIB]);
    for (const e of data.entities) {
      const r = await client.query(
        `insert into entities (slug, label, type, category, community, content_location, source, origin_tag, contributor_id, status)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'published')
         on conflict (slug) where superseded_at is null do nothing returning id`,
        [e.slug, e.label, e.type, e.category, data.community, e.location ?? "Greater Manchester", e.source, data.origin, CONTRIB],
      );
      if (r.rowCount) ents++;
    }
    for (const { src, rel, dst } of data.edges) {
      // Guard: both endpoints must exist, else record the miss (no silent orphan edge).
      const chk = await client.query("select (select 1 from entities where slug=$1 and superseded_at is null) a, (select 1 from entities where slug=$2 and superseded_at is null) b", [src, dst]);
      if (!chk.rows[0].a || !chk.rows[0].b) { missing.push(`${src} -${rel}-> ${dst}`); continue; }
      const r = await client.query(
        `insert into edges (src, dst, rel) select e1.id, e2.id, $3 from entities e1, entities e2
         where e1.slug = $1 and e2.slug = $2
           -- CURRENT versions only. Without this, once any slug has a closed
           -- version the join matches both rows, crosses them, and seeds edges
           -- against history that the graph reader then silently drops.
           and e1.superseded_at is null and e2.superseded_at is null
           and not exists (select 1 from edges x where x.src = e1.id and x.dst = e2.id and x.rel = $3)`,
        [src, dst, rel],
      );
      if (r.rowCount) edges++;
    }
    console.log(JSON.stringify({ level: "info", msg: "expansion seed complete", file: fileArg, entitiesInserted: ents, edgesInserted: edges, edgesSkippedMissingEndpoint: missing }));
  } finally { client.release(); await pool.end(); }
}
main().catch((e: unknown) => { console.error(JSON.stringify({ level: "error", msg: "seed failed", error: e instanceof Error ? e.message : String(e) })); process.exit(1); });
