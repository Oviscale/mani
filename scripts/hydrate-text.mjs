// Enriches thin node summaries + references WITHOUT touching media_* or gallery.
// Reads data/manifests/wiki-batch-22.json (and any --only match), updates ONLY
// summary, references_json and hydrated_at, inside a transaction, and append-logs
// every write to decision_ledger. Companion to hydrate.ts (which also manages the
// gallery); this one is deliberately media-safe for text-only passes over nodes that
// already carry a reviewed image.
//
// Dry run:  node --env-file=.env.local scripts/hydrate-text.mjs 22
// Apply:    node --env-file=.env.local scripts/hydrate-text.mjs 22 --apply
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "@neondatabase/serverless";

const here = path.dirname(fileURLToPath(import.meta.url));
const n = (process.argv[2] ?? "22").replace(/[^0-9]/g, "").padStart(2, "0");
const FILE = path.resolve(here, `../data/manifests/wiki-batch-${n}.json`);
const apply = process.argv.includes("--apply");
const log = (o) => console.log(JSON.stringify(o));

const SUMMARY_MAX = 20000;
const REF_KINDS = new Set(["book", "web", "primary", "article"]);

const entries = JSON.parse(readFileSync(FILE, "utf8"));
if (!Array.isArray(entries)) throw new Error(`${FILE} is not a JSON array`);

const plan = [];
for (const e of entries) {
  const problems = [];
  if (!e.slug) problems.push("missing slug");
  if (!e.summary || e.summary.trim().length < 40) problems.push("summary too short");
  else if (e.summary.length > SUMMARY_MAX) problems.push("summary too long");
  const refs = Array.isArray(e.references) ? e.references.filter((r) => r && r.title && r.url && REF_KINDS.has(r.kind)) : [];
  plan.push({ slug: e.slug, summary: e.summary?.trim(), refs, sumlen: e.summary?.length ?? 0, problems });
}
for (const p of plan) log({ level: p.problems.length ? "warn" : "info", msg: "plan", slug: p.slug, sumlen: p.sumlen, refs: p.refs.length, problems: p.problems });
const blocked = plan.filter((p) => p.problems.length);

if (!apply) { log({ level: "info", msg: "DRY RUN - pass --apply to write", total: plan.length, writable: plan.length - blocked.length }); process.exit(blocked.length ? 1 : 0); }

const url = process.env.DATABASE_URL_UNPOOLED;
if (!url) throw new Error("DATABASE_URL_UNPOOLED is not set");
const pool = new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 10_000 });
const client = await pool.connect();
const summary = { updated: 0, notFound: [], skipped: blocked.map((b) => b.slug) };
try {
  for (const p of plan) {
    if (p.problems.length) continue;
    await client.query("BEGIN");
    try {
      const res = await client.query(
        `update entities set summary = $2, references_json = $3::jsonb, hydrated_at = now()
           where slug = $1 and superseded_at is null and status = 'published'`,
        [p.slug, p.summary, JSON.stringify(p.refs)],
      );
      if (res.rowCount === 0) { await client.query("ROLLBACK"); summary.notFound.push(p.slug); continue; }
      const idRes = await client.query("select id from entities where slug = $1 and superseded_at is null", [p.slug]);
      await client.query(
        "insert into decision_ledger (entity_id, action, reason, actor) values ($1, 'corrected', $2, 'mani:hydrate')",
        [idRes.rows[0]?.id, `text hydrated: ${p.sumlen}c summary, ${p.refs.length} ref(s)`],
      );
      await client.query("COMMIT");
      summary.updated += 1;
    } catch (err) { await client.query("ROLLBACK"); throw err; }
  }
} finally { client.release(); await pool.end(); }
log({ level: "info", msg: "text hydration applied", ...summary });
if (summary.notFound.length) { log({ level: "error", msg: "some not found", notFound: summary.notFound }); process.exitCode = 1; }
