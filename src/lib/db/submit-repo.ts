// Write side of the archive: a public submission becomes one pending entity plus one
// append-only ledger row, in a single transaction. Nothing is ever overwritten.
// The row, SQL and mapping logic is pure and unit-tested; only submitEntity touches the DB.
import { randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "@neondatabase/serverless";
import { DbUnavailableError, directPool } from "@/lib/db/client";
import type { SanitizedSubmission } from "@/lib/http/sanitize";
import { CATEGORIES, TYPES } from "@/lib/http/validation";

export type EntityType = (typeof TYPES)[number];
export type Category = (typeof CATEGORIES)[number];

/**
 * Default principal for an anonymous PUBLIC submission that gives no contributorName.
 * A stranger's web submission must never be attributed to a curator or seed identity —
 * the append-only ledger actor would then falsely claim a named person performed the write.
 * (Edwin's own curated bulk additions use mani:contrib/edwin-luther in the seed scripts.)
 */
export const DEFAULT_CONTRIBUTOR = { id: "mani:contrib/anonymous", displayName: "Anonymous" } as const;

const TYPE_BY_CATEGORY: Record<Category, EntityType> = {
  "Manchester AI & Technology": "work",
  "Words & Phrases": "work",
  Books: "work",
  Academia: "org",
  "Research Papers": "work",
  "Why You Love Manchester": "place",
  Businesses: "org",
  "Community Groups": "org",
  "Political & Community Leaders": "person",
  "Picture Archive": "media",
  Music: "music",
  Art: "work",
  Football: "event",
  Sport: "event",
  Engineering: "work",
  Fashion: "work",
  Film: "work",
  Theatre: "event",
  "Food & Drink": "place",
  "Owt Else": "work",
};

/** Default entity type for a category. A submitter's explicit type always wins. */
export function typeForCategory(category: Category): EntityType {
  return TYPE_BY_CATEGORY[category];
}

/** Reads a year range from free text such as "1982/1997" or "early 1900s". Nulls when unsure. */
export function parseWhen(when: string): { from: number | null; to: number | null } {
  const years = Array.from(when.matchAll(/(?<!\d)(1\d{3}|20\d{2})(?!\d)/g), (m) => Number(m[1]));
  const first = years[0];
  const last = years[years.length - 1];
  if (first === undefined || last === undefined) return { from: null, to: null };
  if (years.length === 1) return { from: first, to: null };
  if (last < first) return { from: null, to: null };
  return { from: first, to: last };
}

/** URL-safe slug from a label, with a suffix so two identical labels never collide on the unique slug column. */
export function slugFor(label: string, suffix: string): string {
  const base =
    label
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60)
      .replace(/-+$/, "") || "submission";
  return `${base}-${suffix}`;
}

export type ContributorRecord = { id: string; displayName: string };

export type EntityRecord = {
  slug: string;
  label: string;
  type: EntityType;
  category: Category;
  community: null;
  content_location: string;
  temporal_from: number | null;
  temporal_to: number | null;
  source: string;
  contributor_id: string;
  origin_tag: string;
  status: "pending";
  supersedes: null;
  superseded_at: null;
};

export type LedgerRecord = { action: "submitted"; reason: string; actor: string };

export type SubmissionRecords = {
  contributor: ContributorRecord;
  entity: EntityRecord;
  ledger: LedgerRecord;
};

/** Pure: turns a sanitised submission into the rows to write. */
export function buildSubmissionRecords(
  input: SanitizedSubmission,
  opts: { newContributorId: string; slugSuffix: string; originTag: string },
): SubmissionRecords {
  const contributor: ContributorRecord = input.contributorName
    ? { id: opts.newContributorId, displayName: input.contributorName }
    : { id: DEFAULT_CONTRIBUTOR.id, displayName: DEFAULT_CONTRIBUTOR.displayName };
  const { from, to } = parseWhen(input.when);
  return {
    contributor,
    entity: {
      slug: slugFor(input.name, opts.slugSuffix),
      label: input.name,
      type: input.type ?? typeForCategory(input.category),
      category: input.category,
      community: null,
      content_location: input.where,
      temporal_from: from,
      temporal_to: to,
      source: input.source,
      contributor_id: contributor.id,
      origin_tag: opts.originTag,
      status: "pending",
      supersedes: null,
      superseded_at: null,
    },
    ledger: {
      action: "submitted",
      reason: JSON.stringify({ injectionFlagged: input.injectionFlagged, note: input.note ?? null, when: input.when }),
      actor: contributor.id,
    },
  };
}

export type SqlStatement = { text: string; columns: string[]; values: unknown[] };

function insertSql(table: string, row: Record<string, unknown>, tail = ""): SqlStatement {
  const columns = Object.keys(row);
  const values = Object.values(row);
  const placeholders = columns.map((_, i) => `$${i + 1}`).join(", ");
  return { text: `insert into ${table} (${columns.join(", ")}) values (${placeholders})${tail}`, columns, values };
}

/** Upsert of the author. Never updates an existing contributor. */
export function contributorUpsertSql(c: ContributorRecord): SqlStatement {
  return insertSql("contributors", { id: c.id, display_name: c.displayName }, " on conflict (id) do nothing");
}

/** Insert only. Returns the new entity id. */
export function entityInsertSql(e: EntityRecord): SqlStatement {
  return insertSql("entities", { ...e }, " returning id::int as id");
}

/** Append-only ledger row. entity_id is bound from the entity just inserted. */
export function ledgerInsertSql(l: LedgerRecord, entityId: number): SqlStatement {
  return insertSql("decision_ledger", { entity_id: entityId, action: l.action, reason: l.reason, actor: l.actor });
}

async function writeSubmission(client: PoolClient, r: SubmissionRecords): Promise<{ id: number }> {
  await client.query("begin");
  try {
    const c = contributorUpsertSql(r.contributor);
    await client.query(c.text, c.values);
    const e = entityInsertSql(r.entity);
    const inserted = await client.query(e.text, e.values);
    const id = Number((inserted.rows as { id: number }[])[0]?.id);
    if (!Number.isInteger(id)) throw new Error("entity insert returned no id");
    const l = ledgerInsertSql(r.ledger, id);
    await client.query(l.text, l.values);
    await client.query("commit");
    return { id };
  } catch (err) {
    await client.query("rollback").catch(() => undefined);
    throw err;
  }
}

/** Writes one pending entity and its ledger row in one transaction, over the unpooled URL. */
export async function submitEntity(input: SanitizedSubmission): Promise<{ id: number }> {
  const records = buildSubmissionRecords(input, {
    newContributorId: `mani:contrib/${randomUUID()}`,
    slugSuffix: randomBytes(3).toString("hex"),
    originTag: `public-submission:${randomUUID()}`,
  });
  const pool = directPool();
  try {
    const client = await pool.connect();
    try {
      return await writeSubmission(client, records);
    } finally {
      client.release();
    }
  } catch (e) {
    if (e instanceof DbUnavailableError) throw e;
    throw new DbUnavailableError(e instanceof Error ? e.message : String(e));
  } finally {
    await pool.end().catch(() => undefined);
  }
}
