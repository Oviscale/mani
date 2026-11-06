// Read-path smoke test against the seeded Neon DB (mirrors graph-repo's queries).
// Usage: node --env-file=.env.local scripts/smoke-graph.ts
import { Pool } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED;
  if (!url) { console.error("DATABASE_URL_UNPOOLED is not set"); process.exit(1); }
  const pool = new Pool({ connectionString: url });
  const c = await pool.connect();
  try {
    const nodes = await c.query(
      "select count(*)::int n, count(distinct community)::int comms from entities where superseded_at is null and status='published'",
    );
    const edges = await c.query("select count(*)::int n from edges where superseded_at is null");
    const sample = await c.query(
      `select s.label src, e.rel, d.label dst from edges e
         join entities s on s.id=e.src join entities d on d.id=e.dst
        where e.superseded_at is null and e.rel <> 'in' order by random() limit 5`,
    );
    console.log(JSON.stringify({
      level: "info", msg: "read-path smoke ok",
      nodes: nodes.rows[0].n, communities: nodes.rows[0].comms, edges: edges.rows[0].n,
      sampleTypedEdges: sample.rows.map((r: { src: string; rel: string; dst: string }) => `${r.src} —${r.rel}→ ${r.dst}`),
    }, null, 2));
    if (nodes.rows[0].n < 1 || edges.rows[0].n < 1) process.exit(1);
  } finally {
    c.release();
    await pool.end();
  }
}
main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : String(e)); process.exit(1); });
