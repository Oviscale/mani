// Hydrates existing published entities with a written summary, references and a
// reviewed image gallery, from data/manifests/wiki-batch-*.json. Append-content,
// not a correction: it UPDATEs the current row's additive wiki columns (005) and,
// where the lead image passes the media-manifest validator, the media_* fields.
// Every write is logged to the append-only decision_ledger.
//
// Dry run (validate + report, no writes):  node --env-file=.env.local scripts/hydrate.ts
// Apply:                                    node --env-file=.env.local scripts/hydrate.ts --apply
//
// Images are validated through the SAME validator the media manifest uses, so an
// image with a bad licence, untrusted host, missing checksum or no attribution is
// quarantined and NOT published — the summary and references still land.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { directPool } from "../src/lib/db/client.ts";
import { FACTS_COLUMN_AVAILABLE } from "../src/lib/db/content-repo.ts";
import { validateManifest } from "../src/lib/content/media-manifest.ts";
import { parseFacts } from "../src/lib/content/node-facts.ts";
import { gradeHydration } from "../src/lib/content/hydration-grade.ts";
import type { GalleryImage, WikiReference } from "../src/lib/graph/shape.ts";

type GalleryInput = GalleryImage & { retrieval_date?: string };
type NodeEntry = {
  slug: string;
  summary: string;
  references?: WikiReference[];
  gallery?: GalleryInput[];
  /** Typed infobox rows. Written only once migration 007 is applied. */
  facts?: unknown[];
};

const REF_KINDS = new Set(["book", "web", "primary", "article"]);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SUMMARY_MAX = 20000; // mirrors migration 005 entities_summary_len_chk
const here = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST_DIR = path.resolve(here, "../data/manifests");

function log(obj: Record<string, unknown>) {
  console.log(JSON.stringify(obj));
}

/** Load wiki-batch-*.json as a flat list. `--only <substr>` limits to matching files
 *  (e.g. `--only 07` or `--only 07,08`), so a re-run does not re-ledger earlier batches. */
function loadEntries(): NodeEntry[] {
  const onlyIdx = process.argv.indexOf("--only");
  const only = onlyIdx >= 0 ? (process.argv[onlyIdx + 1] ?? "").split(",").filter(Boolean) : null;
  const files = readdirSync(MANIFEST_DIR)
    .filter((n) => /^wiki-batch-.*\.json$/.test(n))
    .filter((n) => !only || only.some((o) => n.includes(o)))
    .sort();
  const out: NodeEntry[] = [];
  for (const f of files) {
    const parsed = JSON.parse(readFileSync(path.join(MANIFEST_DIR, f), "utf8")) as unknown;
    if (!Array.isArray(parsed)) throw new Error(`${f} is not a JSON array`);
    out.push(...(parsed as NodeEntry[]));
    log({ level: "info", msg: "loaded manifest", file: f, entries: (parsed as unknown[]).length });
  }
  return out;
}

/** Shape-check an entry and return [problems, cleanReferences]. */
function checkEntry(e: NodeEntry): { problems: string[]; references: WikiReference[]; facts: ReturnType<typeof parseFacts> } {
  const problems: string[] = [];
  if (!e.slug || typeof e.slug !== "string") problems.push("missing slug");
  if (!e.summary || typeof e.summary !== "string" || e.summary.trim().length < 40) problems.push("summary too short (<40 chars)");
  else if (e.summary.length > SUMMARY_MAX) problems.push(`summary too long (>${SUMMARY_MAX} chars, exceeds DB CHECK)`);
  const references: WikiReference[] = [];
  for (const r of e.references ?? []) {
    if (!r || typeof r.title !== "string" || !REF_KINDS.has(r.kind)) { problems.push(`bad reference: ${JSON.stringify(r)}`); continue; }
    // publisher and accessed are what separate a citation from a bare link. A
    // malformed one is rejected rather than stored, and never invented here.
    if (r.publisher != null && (typeof r.publisher !== "string" || !r.publisher.trim())) {
      problems.push(`reference publisher must be a non-empty string: ${r.title}`);
      continue;
    }
    if (r.accessed != null) {
      if (typeof r.accessed !== "string" || !ISO_DATE.test(r.accessed)) {
        problems.push(`reference accessed must be YYYY-MM-DD: ${r.title}`);
        continue;
      }
      const when = new Date(`${r.accessed}T00:00:00Z`);
      if (Number.isNaN(when.getTime()) || when.getTime() > Date.now()) {
        problems.push(`reference accessed is not a real past date: ${r.title} (${r.accessed})`);
        continue;
      }
    }
    references.push(r);
  }
  // Facts pass the same validator the page renders through, so a row that would
  // be dropped at render time is reported here instead of being stored silently.
  const rawFacts = Array.isArray(e.facts) ? e.facts : [];
  const facts = parseFacts(rawFacts);
  if (rawFacts.length > facts.length) {
    problems.push(`${rawFacts.length - facts.length} infobox row(s) rejected by the facts validator`);
  }
  return { problems, references, facts };
}

/** Validate a gallery through the media-manifest validator; only approved images are kept. */
function reviewGallery(e: NodeEntry): { approved: GalleryImage[]; notes: string[] } {
  const notes: string[] = [];
  const raw = (e.gallery ?? []).map((g, i) => ({
    id: `${e.slug}-img-${i}`,
    subject: e.slug,
    category: "Places",
    image_url: g.url,
    source_url: g.source_url,
    checksum: g.sha1 ? { algorithm: "sha1" as const, value: g.sha1 } : undefined,
    licence: g.license,
    attribution: g.attribution ?? undefined,
    caption: g.caption || g.alt || e.slug,
    alt: g.alt,
    retrieval_date: g.retrieval_date, // required in the batch file; a missing one is quarantined, never fabricated
  }));
  const result = validateManifest(raw);
  for (const q of result.quarantined) notes.push(`quarantined ${q.record.id}: ${q.reasons.join("; ")}`);
  for (const inv of result.invalid) notes.push(`invalid #${inv.index} (${inv.id ?? "?"}): ${inv.errors.join("; ")}`);
  const approved: GalleryImage[] = result.approved.map((a) => ({
    url: a.record.image_url,
    source_url: a.record.source_url,
    alt: a.record.alt ?? a.record.caption,
    caption: a.record.caption,
    license: a.licence_label,
    attribution: a.attribution_line,
    sha1: a.record.checksum?.value ?? null,
  }));
  return { approved, notes };
}

async function main() {
  const apply = process.argv.includes("--apply");
  const entries = loadEntries();
  const plan: {
    slug: string;
    summaryChars: number;
    refs: number;
    images: number;
    notes: string[];
    problems: string[];
    layer: number;
    sections: number;
    citedRefs: number;
    words: number;
    missing: string[];
  }[] = [];

  for (const e of entries) {
    const { problems, references, facts } = checkEntry(e);
    const { approved, notes } = reviewGallery(e);
    // Grade against the floors in docs/design/HYDRATION-PLAN-GROKIPEDIA-PARITY.md,
    // so a batch reports the depth it reached rather than only that it parsed.
    const grade = gradeHydration({
      slug: e.slug,
      summary: e.summary,
      references,
      images: approved.length,
      facts: facts.length,
    });
    plan.push({
      slug: e.slug,
      summaryChars: e.summary?.length ?? 0,
      refs: references.length,
      images: approved.length,
      notes,
      problems,
      layer: grade.layer,
      sections: grade.sections,
      citedRefs: grade.citedReferences,
      words: grade.words,
      missing: grade.missing,
    });
  }

  for (const p of plan) log({ level: p.problems.length ? "warn" : "info", msg: "plan", ...p });
  const blocked = plan.filter((p) => p.problems.length);
  if (blocked.length) log({ level: "warn", msg: "entries with problems will be skipped", slugs: blocked.map((b) => b.slug) });

  const byLayer = plan.reduce<Record<string, number>>((acc, p) => {
    const key = `layer${p.layer}`;
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});
  log({
    level: "info",
    msg: "hydration depth",
    ...byLayer,
    factsColumn: FACTS_COLUMN_AVAILABLE ? "available" : "pending migration 007",
  });

  if (!apply) {
    log({ level: "info", msg: "DRY RUN complete — pass --apply to write", total: plan.length, writable: plan.length - blocked.length });
    return;
  }

  const pool = directPool();
  const client = await pool.connect();
  const summary = { updated: 0, notFound: [] as string[], skipped: [] as string[], withImage: 0 };
  try {
    for (const e of entries) {
      const { problems, references, facts } = checkEntry(e);
      if (problems.length) { summary.skipped.push(e.slug); continue; }
      const { approved } = reviewGallery(e);
      const lead = approved[0];
      // The infobox column only exists once migration 007 has run; writing to it
      // before that would reject the whole statement.
      const writeFacts = FACTS_COLUMN_AVAILABLE && facts.length > 0;
      const factsForWrite = facts.map((f) => ({
        label: f.label,
        value: f.value,
        as_of: f.asOf,
        source_url: f.sourceUrl,
      }));
      await client.query("BEGIN");
      try {
        const res = await client.query(
          `update entities set
             summary = $2,
             references_json = $3::jsonb,
             gallery = $4::jsonb,
             hydrated_at = now()
             ${writeFacts ? `, facts = $${lead ? 11 : 5}::jsonb` : ""}
             ${lead ? `, media_url = $5, media_caption = $6, media_alt = $7, media_attribution = $8,
                        media_license = $9, media_rights = $10, media_state = 'approved'` : ""}
           where slug = $1 and superseded_at is null and status = 'published'`,
          [
            ...(lead
              ? [e.slug, e.summary.trim(), JSON.stringify(references), JSON.stringify(approved),
                 lead.url, lead.caption ?? null, lead.alt, lead.attribution ?? null, lead.license, lead.license]
              : [e.slug, e.summary.trim(), JSON.stringify(references), JSON.stringify(approved)]),
            ...(writeFacts ? [JSON.stringify(factsForWrite)] : []),
          ],
        );
        if (res.rowCount === 0) {
          await client.query("ROLLBACK");
          summary.notFound.push(e.slug);
          continue;
        }
        const idRes = await client.query("select id from entities where slug = $1 and superseded_at is null", [e.slug]);
        const entityId = idRes.rows[0]?.id;
        await client.query(
          "insert into decision_ledger (entity_id, action, reason, actor) values ($1, 'corrected', $2, 'mani:hydrate')",
          [entityId, `hydrated: ${references.length} refs, ${approved.length} image(s)`],
        );
        await client.query("COMMIT");
        summary.updated += 1;
        if (lead) summary.withImage += 1;
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }
  } finally {
    client.release();
    await pool.end();
  }
  log({ level: "info", msg: "hydration applied", ...summary });
  if (summary.notFound.length > 0 || summary.skipped.length > 0) {
    log({ level: "error", msg: "some entries did not hydrate", notFound: summary.notFound, skipped: summary.skipped });
    process.exitCode = 1;
  }
}

main().catch((e: unknown) => {
  log({ level: "error", msg: "hydration failed", error: e instanceof Error ? e.message : String(e) });
  process.exit(1);
});
