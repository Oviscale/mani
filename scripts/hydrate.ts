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
import { validateFacts, type FactRejection, type NodeFact } from "../src/lib/content/node-facts.ts";
import { gradeHydration } from "../src/lib/content/hydration-grade.ts";
import { referenceProblem } from "../src/lib/content/reference-quality.ts";
import { selectWritable } from "../src/lib/content/hydrate-gate.ts";
import { buildHydrateStatement } from "../src/lib/db/hydrate-statement.ts";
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
const SUMMARY_MAX = 20000; // mirrors migration 005 entities_summary_len_chk
const here = path.dirname(fileURLToPath(import.meta.url));
// `--manifest-dir <path>` reads the batch files from somewhere else, so the real
// entry point can be run against a fixture. It is refused together with --apply:
// only data/manifests is ever written to the database.
const manifestDirIdx = process.argv.indexOf("--manifest-dir");
const manifestDirArg = manifestDirIdx >= 0 ? process.argv[manifestDirIdx + 1] : undefined;
const MANIFEST_DIR = manifestDirArg ? path.resolve(manifestDirArg) : path.resolve(here, "../data/manifests");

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
function checkEntry(e: NodeEntry): {
  problems: string[];
  references: WikiReference[];
  facts: NodeFact[];
  factRejections: FactRejection[];
} {
  const problems: string[] = [];
  if (!e.slug || typeof e.slug !== "string") problems.push("missing slug");
  if (!e.summary || typeof e.summary !== "string" || e.summary.trim().length < 40) problems.push("summary too short (<40 chars)");
  else if (e.summary.length > SUMMARY_MAX) problems.push(`summary too long (>${SUMMARY_MAX} chars, exceeds DB CHECK)`);
  const references: WikiReference[] = [];
  for (const r of e.references ?? []) {
    // `kind` is the script's own concern: the database column is an enum and the
    // library never reads it.
    if (!r || !REF_KINDS.has(r.kind)) { problems.push(`bad reference: ${JSON.stringify(r)}`); continue; }
    // A publisher that is PRESENT must be a usable string. Stricter than the
    // library on purpose: the library only needs one to identify an offline
    // source, while a stored empty publisher renders as a stray separator.
    if (r.publisher != null && (typeof r.publisher !== "string" || !r.publisher.trim())) {
      problems.push(`reference publisher must be a non-empty string: ${r.title}`);
      continue;
    }
    // Everything else - title, a stated url that must be usable, an offline
    // source's author or publisher, and the accessed date - is ONE rule, shared
    // with the page and the grader. Re-implementing any of it is what let this
    // script store javascript: links and impossible calendar dates the library
    // called malformed; the divergence was found by adversarial review, twice.
    const fault = referenceProblem(r);
    if (fault) {
      problems.push(`reference ${fault}: ${JSON.stringify(r.title)}`);
      continue;
    }
    references.push(r);
  }
  // Facts pass the same validator the page renders through, so a row that would
  // be dropped at render time is reported here instead of being stored silently.
  // A row failing any rule is rejected whole, never stored with its bad field
  // blanked, and each rejection is named here with its label and its reason.
  const { facts, rejected: factRejections } = validateFacts(Array.isArray(e.facts) ? e.facts : []);
  for (const r of factRejections) {
    problems.push(`infobox row ${r.index + 1} rejected: "${r.label}" - ${r.reason}`);
  }
  return { problems, references, facts, factRejections };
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
  if (manifestDirIdx >= 0 && !manifestDirArg) throw new Error("--manifest-dir needs a path");
  if (apply && manifestDirArg) throw new Error("--manifest-dir is dry-run only and cannot be combined with --apply");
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
    unresolvedMarkers: number;
    distinctSources: number;
    malformedCitedRefs: number;
    duplicateCitedRefs: number;
    missingLayer2: string[];
    truncated: boolean;
    factRejections: FactRejection[];
  }[] = [];

  // The checked entries, in order, so the apply path uses the SAME verdict the
  // dry run reported rather than calling checkEntry a second time.
  const checked: { entry: NodeEntry; problems: string[]; references: WikiReference[]; facts: NodeFact[] }[] = [];

  for (const e of entries) {
    const { problems, references, facts, factRejections } = checkEntry(e);
    checked.push({ entry: e, problems, references, facts });
    const { approved, notes } = reviewGallery(e);
    // Grade against the floors in docs/design/HYDRATION-PLAN-GROKIPEDIA-PARITY.md,
    // section 6.1, so a batch reports the depth it reached rather than only that
    // it parsed.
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
      unresolvedMarkers: grade.unresolvedMarkers,
      distinctSources: grade.distinctSources,
      malformedCitedRefs: grade.malformedReferences,
      duplicateCitedRefs: grade.duplicateReferences,
      missingLayer2: grade.missingLayer2,
      truncated: grade.truncated,
      factRejections,
    });
  }

  for (const p of plan) {
    const warn = p.problems.length > 0 || p.unresolvedMarkers > 0 || p.truncated;
    log({ level: warn ? "warn" : "info", msg: "plan", ...p });
  }
  // A body over the section cap is cut: every heading past the cap and all the
  // text beneath it is dropped from the page. That is content a reader will not
  // see, so it is reported by name. It does not block.
  const truncated = plan.filter((p) => p.truncated);
  if (truncated.length) {
    log({
      level: "warn",
      msg: "body exceeds the section cap: every section past the cap, and its text, is dropped from the page",
      slugs: truncated.map((p) => p.slug),
    });
  }
  // Each rejected infobox row, with its label and the reason, so the fix is
  // known without re-deriving it. The entry is skipped until the row is fixed.
  for (const p of plan) {
    for (const r of p.factRejections) {
      log({ level: "warn", msg: "infobox row rejected", slug: p.slug, row: r.index + 1, label: r.label, reason: r.reason });
    }
  }
  // A [n] that matches no reference is kept on the page as literal text. That is
  // right for a bracketed year, and wrong for a citation whose reference is
  // missing, so each one is reported for a person to check. It does not block.
  const unresolved = plan.filter((p) => p.unresolvedMarkers > 0);
  if (unresolved.length) {
    log({
      level: "warn",
      msg: "bracketed [n] markers match no reference and will render as literal text",
      entries: unresolved.map((p) => ({ slug: p.slug, unresolvedMarkers: p.unresolvedMarkers })),
    });
  }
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
    // Entries with problems are filtered OUT here rather than skipped inside the
    // loop. A `continue` guard is one deletion away from writing a bad entry and
    // survived mutation precisely because the apply path has no test; a filter
    // leaves nothing to delete. `writable` is derived from the same `checked`
    // verdicts the dry run printed, so the two paths cannot disagree.
    const { writable, skipped } = selectWritable(checked);
    summary.skipped.push(...skipped.map((c) => c.entry.slug));

    for (const { entry: e, references, facts } of writable) {
      const { approved } = reviewGallery(e);
      const lead = approved[0];
      // The statement and its parameters are built by a pure, unit-tested
      // function, so a column can never be paired with another column's value.
      const statement = buildHydrateStatement({
        slug: e.slug,
        summary: e.summary,
        references,
        gallery: approved,
        lead,
        facts: facts.map((f) => ({ label: f.label, value: f.value, as_of: f.asOf, source_url: f.sourceUrl })),
        factsColumnAvailable: FACTS_COLUMN_AVAILABLE,
      });
      await client.query("BEGIN");
      try {
        const res = await client.query(statement.sql, statement.params);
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
