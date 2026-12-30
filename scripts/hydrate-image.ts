// Adds a reviewed lead image to already-hydrated entities WITHOUT touching their
// summary or references. Reads data/manifests/images-batch-*.json, validates each
// image through the SAME media-manifest validator used elsewhere (licence, trusted
// host, checksum, attribution, alt, past retrieval date), and only an approved image
// is written to the media_* fields and gallery. Every write is append-logged to the
// decision_ledger. An image that fails any rule is quarantined and reported, never
// published — the entity keeps its honest "No image yet" state.
//
// Dry run:  node --env-file=.env.local scripts/hydrate-image.ts
// Apply:    node --env-file=.env.local scripts/hydrate-image.ts --apply
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { directPool } from "../src/lib/db/client.ts";
import { validateManifest } from "../src/lib/content/media-manifest.ts";
import { imageWriteVerdict } from "../src/lib/content/hydrate-overwrite.ts";

type ImageEntry = {
  slug: string;
  url: string;
  source_url: string;
  alt: string;
  caption: string;
  license: string;
  sha1: string;
  attribution?: string | null;
  retrieval_date: string;
};

const here = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST_DIR = path.resolve(here, "../data/manifests");
const log = (o: Record<string, unknown>) => console.log(JSON.stringify(o));

function load(): ImageEntry[] {
  const onlyIdx = process.argv.indexOf("--only");
  const only = onlyIdx >= 0 ? (process.argv[onlyIdx + 1] ?? "").split(",").filter(Boolean) : null;
  const files = readdirSync(MANIFEST_DIR)
    .filter((n) => /^images-batch-.*\.json$/.test(n))
    .filter((n) => !only || only.some((o) => n.includes(o)))
    .sort();
  const out: ImageEntry[] = [];
  for (const f of files) {
    const parsed = JSON.parse(readFileSync(path.join(MANIFEST_DIR, f), "utf8")) as unknown;
    if (!Array.isArray(parsed)) throw new Error(`${f} is not a JSON array`);
    out.push(...(parsed as ImageEntry[]));
    log({ level: "info", msg: "loaded", file: f, entries: (parsed as unknown[]).length });
  }
  return out;
}

async function main() {
  const apply = process.argv.includes("--apply");
  // A node that already carries an approved image is enriched by nothing this
  // script can offer, so by default it is left alone. Replacing one is a separate
  // decision and has to be asked for; it is recorded in the ledger when it happens.
  const replace = process.argv.includes("--replace");
  const entries = load();

  // Validate every image through the shared validator before any write.
  const reviewed = entries.map((e) => {
    const res = validateManifest([{
      id: e.slug, subject: e.slug, category: "Places",
      image_url: e.url, source_url: e.source_url,
      checksum: { algorithm: "sha1" as const, value: e.sha1 },
      licence: e.license, attribution: e.attribution ?? undefined,
      caption: e.caption, alt: e.alt, retrieval_date: e.retrieval_date,
    }]);
    const ok = res.approved[0];
    return { e, ok, reason: ok ? null : (res.quarantined[0]?.reasons.join("; ") ?? res.invalid[0]?.errors.join("; ") ?? "unknown") };
  });

  for (const r of reviewed) log({ level: r.ok ? "info" : "warn", msg: "review", slug: r.e.slug, approved: !!r.ok, reason: r.reason });
  const good = reviewed.filter((r) => r.ok);
  if (!apply) { log({ level: "info", msg: "DRY RUN — pass --apply", total: reviewed.length, approved: good.length }); return; }

  const pool = directPool();
  const client = await pool.connect();
  const summary = { updated: 0, notFound: [] as string[], leftAlone: [] as string[], skipped: reviewed.filter((r) => !r.ok).map((r) => r.e.slug) };
  try {
    for (const r of good) {
      const a = r.ok!;
      // Read the row before writing it. Without this the update below replaced
      // whatever was there: measured against production on 30 December 2026, that
      // was 179 approved images and 54 galleries.
      const heldRes = await client.query(
        "select media_url, media_state, gallery from entities where slug = $1 and superseded_at is null and status = 'published'",
        [r.e.slug],
      );
      const held = heldRes.rows[0] as { media_url: string | null; media_state: string | null; gallery: unknown } | undefined;
      if (held) {
        const verdict = imageWriteVerdict(held, { url: a.record.image_url });
        if (!verdict.write && !replace) {
          log({ level: "warn", msg: "left alone", slug: r.e.slug, reason: verdict.reason });
          summary.leftAlone.push(r.e.slug);
          continue;
        }
        if (!verdict.write) log({ level: "warn", msg: "replacing on --replace", slug: r.e.slug, reason: verdict.reason });
      }
      const gallery = [{
        url: a.record.image_url, source_url: a.record.source_url,
        alt: a.record.alt ?? a.record.caption, caption: a.record.caption,
        license: a.licence_label, attribution: a.attribution_line, sha1: a.record.checksum?.value ?? null,
      }];
      await client.query("BEGIN");
      try {
        const res = await client.query(
          `update entities set
             media_url = $2, media_caption = $3, media_alt = $4, media_attribution = $5,
             media_license = $6, media_rights = $7, media_state = 'approved',
             gallery = $8::jsonb
           where slug = $1 and superseded_at is null and status = 'published'`,
          [r.e.slug, a.record.image_url, a.record.caption, a.record.alt ?? a.record.caption,
           a.attribution_line, a.licence_label, a.licence_label, JSON.stringify(gallery)],
        );
        if (res.rowCount === 0) { await client.query("ROLLBACK"); summary.notFound.push(r.e.slug); continue; }
        const idRes = await client.query("select id from entities where slug = $1 and superseded_at is null", [r.e.slug]);
        await client.query(
          "insert into decision_ledger (entity_id, action, reason, actor) values ($1, 'hydrated', $2, 'mani:hydrate')",
          [idRes.rows[0]?.id, `image ${replace ? "replaced" : "added"}: ${a.licence_label}, source ${a.record.source_url}`],
        );
        await client.query("COMMIT");
        summary.updated += 1;
      } catch (err) { await client.query("ROLLBACK"); throw err; }
    }
  } finally { client.release(); await pool.end(); }
  log({ level: "info", msg: "image hydration applied", ...summary });
  if (summary.notFound.length) { log({ level: "error", msg: "some not found", notFound: summary.notFound }); process.exitCode = 1; }
}

main().catch((e: unknown) => { log({ level: "error", msg: "failed", error: e instanceof Error ? e.message : String(e) }); process.exit(1); });
