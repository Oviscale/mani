// Seeds Manchester academics across disciplines, with their key published works
// as cited references.
//
// Why: on 2 January 2027 the Academia category held 49 published rows, and every
// one was a school, a building, or a physicist of the Rutherford generation.
// No living academic in sociology, law, music, architecture, education or the
// environment appeared, and not one row named a published work.
//
// The roster in data/hydrate/academics.json was compiled from Crossref records
// and university staff pages; each work carries the URL that proves it exists.
// The rules about which rows qualify live in src/lib/content/academic-seed.ts
// with their tests, not here.
//
// Idempotent: a slug the graph already holds is skipped, and the insert is
// `on conflict do nothing`.
//
// Usage: doppler run --project oviscale-platform --config dev -- npx tsx scripts/seed-academics.ts [--apply]
import { readFileSync } from "node:fs";
import path from "node:path";
import { Pool } from "@neondatabase/serverless";
import { academicSeedRows, type Academic } from "../src/lib/content/academic-seed.ts";

const ORIGIN = "academics-2027-01";
const CONTRIB = "mani:contrib/edwin-luther";
const APPLY = process.argv.includes("--apply");

const log = (o: Record<string, unknown>) => console.log(JSON.stringify({ level: "info", ...o }));

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL ?? process.env.DATABASE_URL_UNPOOLED;
  if (!url) throw new Error("DATABASE_URL_UNPOOLED is not set");
  const roster: Academic[] = JSON.parse(
    readFileSync(path.resolve(process.cwd(), "data/hydrate/academics.json"), "utf8"),
  );

  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    const live = await client.query<{ slug: string }>(
      "select slug from entities where superseded_at is null and status = 'published'",
    );
    const existing = new Set(live.rows.map((r) => r.slug));
    const rows = academicSeedRows(roster, existing);
    log({ msg: "academic rows resolved", roster: roster.length, live: existing.size, toInsert: rows.length });

    if (!APPLY) {
      for (const r of rows) log({ msg: "would insert", slug: r.slug, refs: r.references.length, edge: r.edges[0]?.dstSlug });
      log({ msg: "dry run; pass --apply to write" });
      return;
    }

    await client.query(
      "insert into contributors (id, display_name) values ($1, 'Edwin Luther') on conflict (id) do nothing",
      [CONTRIB],
    );
    let ents = 0;
    let edges = 0;
    const missingInstitution: string[] = [];
    for (const r of rows) {
      const ins = await client.query(
        `insert into entities (slug, label, type, category, community, content_location, summary, references_json, origin_tag, contributor_id, status)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'published')
         on conflict (slug) where superseded_at is null do nothing returning id`,
        [r.slug, r.label, r.type, r.category, "academia-manchester", "Manchester", r.summary, JSON.stringify(r.references), ORIGIN, CONTRIB],
      );
      if (ins.rowCount) ents += 1;
      for (const e of r.edges) {
        const made = await client.query(
          `insert into edges (src, dst, rel) select e1.id, e2.id, $3 from entities e1, entities e2
           where e1.slug = $1 and e2.slug = $2
             and e1.superseded_at is null and e2.superseded_at is null
             and not exists (select 1 from edges x where x.src = e1.id and x.dst = e2.id and x.rel = $3)`,
          [r.slug, e.dstSlug, e.rel],
        );
        if (made.rowCount) edges += 1;
        else missingInstitution.push(`${r.slug} -> ${e.dstSlug}`);
      }
    }
    log({ msg: "academic seed complete", entitiesInserted: ents, edgesInserted: edges, edgesNotMade: missingInstitution });
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(JSON.stringify({ level: "error", msg: "academic seed failed", error: String(error) }));
  process.exit(1);
});
