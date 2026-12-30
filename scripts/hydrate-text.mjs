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
import { referenceProblem } from "../src/lib/content/reference-quality.ts";
import { selectWritable } from "../src/lib/content/hydrate-gate.ts";
import { textWriteVerdict } from "../src/lib/content/hydrate-overwrite.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
// The batch number is the first POSITIONAL argument, not argv[2]. Reading argv[2]
// meant `--manifest-dir=/tmp/mani-textgate-F60yK8 22` stripped the non-digits out
// of the PATH and asked for batch 608, and `--apply 22` asked for batch 00.
// `--manifest-dir <path>` also has to skip its own value.
const positional = (() => {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--manifest-dir") { i++; continue; }
    if (a.startsWith("--")) continue;
    return a;
  }
  return undefined;
})();
const n = (positional ?? "22").replace(/[^0-9]/g, "").padStart(2, "0");
if (!/^[0-9]{2,}$/.test(n)) throw new Error(`batch number must be digits, got "${positional}"`);
const apply = process.argv.includes("--apply");
// A row holding a longer summary or a longer reference list is not improved by this
// pass, so by default it is left alone. Shortening one is a separate decision and
// has to be asked for; the ledger records that it was asked for.
const replace = process.argv.includes("--replace");
// `--manifest-dir <path>` reads the batch file from somewhere else, so the real
// entry point can be exercised against a fixture. Refused together with --apply,
// exactly as scripts/hydrate.ts refuses it: only data/manifests is ever written
// to the database.
// Both spellings. `indexOf("--manifest-dir")` alone does not match
// `--manifest-dir=<path>`, so the equals form was silently ignored: the script
// read the real data/manifests AND accepted --apply, which is the opposite of
// what the flag is for.
const manifestDirIdx = process.argv.indexOf("--manifest-dir");
const manifestDirEq = process.argv.find((a) => a.startsWith("--manifest-dir="));
const manifestDirArg = manifestDirEq
  ? manifestDirEq.slice("--manifest-dir=".length)
  : manifestDirIdx >= 0
    ? process.argv[manifestDirIdx + 1]
    : undefined;
if ((manifestDirIdx >= 0 || manifestDirEq !== undefined) && !manifestDirArg) throw new Error("--manifest-dir needs a path");
if (apply && manifestDirArg) throw new Error("--manifest-dir is dry-run only and cannot be combined with --apply");
const MANIFEST_DIR = manifestDirArg ? path.resolve(manifestDirArg) : path.resolve(here, "../data/manifests");
const FILE = path.join(MANIFEST_DIR, `wiki-batch-${n}.json`);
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
  // The SAME gate scripts/hydrate.ts uses. This used to FILTER on
  // `r && r.title && r.url && REF_KINDS.has(r.kind)`, so a reference the gated
  // path refuses was dropped from the written array in silence: a zero-width
  // title is truthy and passed, and an offline book with no url was discarded
  // even though the url requirement was retired on 14 December 2026. A bad
  // reference is now a PROBLEM, which blocks the row rather than shortening it.
  const refs = [];
  for (const [i, r] of (Array.isArray(e.references) ? e.references : []).entries()) {
    const fault = referenceProblem(r);
    if (fault) { problems.push(`reference ${i + 1}: ${fault}`); continue; }
    if (!REF_KINDS.has(r.kind)) { problems.push(`reference ${i + 1}: kind "${r.kind}" is not one of ${[...REF_KINDS].join(", ")}`); continue; }
    refs.push(r);
  }
  plan.push({ slug: e.slug, summary: e.summary?.trim(), refs, sumlen: e.summary?.length ?? 0, problems });
}
for (const p of plan) log({ level: p.problems.length ? "warn" : "info", msg: "plan", slug: p.slug, sumlen: p.sumlen, refs: p.refs.length, problems: p.problems });
// The same gate scripts/hydrate.ts uses, for the same reason its header gives:
// a bare `continue` inside a loop that opens a database cannot be reached by a
// test, so deleting it survives the whole suite.
const { writable, skipped: blocked } = selectWritable(plan);

if (!apply) { log({ level: "info", msg: "DRY RUN - pass --apply to write", total: plan.length, writable: plan.length - blocked.length }); process.exit(blocked.length ? 1 : 0); }

const url = process.env.DATABASE_URL_UNPOOLED;
if (!url) throw new Error("DATABASE_URL_UNPOOLED is not set");
const pool = new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 10_000 });
const client = await pool.connect();
const summary = { updated: 0, notFound: [], leftAlone: [], skipped: blocked.map((b) => b.slug) };
try {
  for (const p of writable) {
    // Read the row before writing it. Without this the update below replaced
    // whatever was there: measured against production on 30 December 2026, that
    // was 60 summaries over 600 characters and 51 reference lists of more than one.
    const heldRes = await client.query(
      "select summary, references_json from entities where slug = $1 and superseded_at is null and status = 'published'",
      [p.slug],
    );
    const held = heldRes.rows[0];
    if (held) {
      const verdict = textWriteVerdict(
        { summary: held.summary, references: held.references_json },
        { summary: p.summary, references: p.refs },
      );
      if (!verdict.write && !replace) {
        log({ level: "warn", msg: "left alone", slug: p.slug, reason: verdict.reason });
        summary.leftAlone.push(p.slug);
        continue;
      }
      if (!verdict.write) log({ level: "warn", msg: "replacing on --replace", slug: p.slug, reason: verdict.reason });
    }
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
        "insert into decision_ledger (entity_id, action, reason, actor) values ($1, 'hydrated', $2, 'mani:hydrate')",
        [idRes.rows[0]?.id, `text hydrated: ${p.sumlen}c summary, ${p.refs.length} ref(s)`],
      );
      await client.query("COMMIT");
      summary.updated += 1;
    } catch (err) { await client.query("ROLLBACK"); throw err; }
  }
} finally { client.release(); await pool.end(); }
log({ level: "info", msg: "text hydration applied", ...summary });
// notFound OR skipped, matching scripts/hydrate.ts. Reporting only notFound meant
// an apply run that silently skipped every blocked row exited 0 and read as a
// clean import.
if (summary.notFound.length || summary.skipped.length) {
  log({ level: "error", msg: "some entries did not hydrate", notFound: summary.notFound, skipped: summary.skipped });
  process.exitCode = 1;
}
