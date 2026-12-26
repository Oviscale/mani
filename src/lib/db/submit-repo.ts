// Write side of the archive: a public submission becomes one pending entity plus one
// append-only ledger row, in a single transaction. Nothing is ever overwritten.
// The row, SQL and mapping logic is pure and unit-tested; only submitEntity touches the DB.
import { randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "@neondatabase/serverless";
import { DbUnavailableError, directPool } from "@/lib/db/client";
import { errorFields, log } from "@/lib/log";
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

/** Curator and seed names a public submitter may never claim. Compared by skeleton, see nameSkeleton. */
const RESERVED_CONTRIBUTOR_NAMES = ["edwin luther", "manchester seed"];

/**
 * Latin look-alikes folded to Latin. Only the letters the reserved names need, plus the
 * common Cyrillic and Greek confusables of them. Keys are lower-case because folding runs
 * after lower-casing.
 */
const CONFUSABLE_TO_LATIN = new Map<string, string>([
  ["а", "a"], // Cyrillic а
  ["α", "a"], // Greek α
  ["с", "c"], // Cyrillic с
  ["ԁ", "d"], // Cyrillic ԁ
  ["е", "e"], // Cyrillic е
  ["ε", "e"], // Greek ε
  ["і", "i"], // Cyrillic і
  ["ı", "i"], // Latin dotless ı
  ["ι", "i"], // Greek ι
  ["ӏ", "l"], // Cyrillic ӏ
  ["о", "o"], // Cyrillic о
  ["ο", "o"], // Greek ο
  ["р", "p"], // Cyrillic р
  ["ѕ", "s"], // Cyrillic ѕ
  ["τ", "t"], // Greek τ
  ["х", "x"], // Cyrillic х
  ["ԝ", "w"], // Cyrillic ԝ
  ["һ", "h"], // Cyrillic һ
]);

/**
 * Best-effort skeleton for impersonation checks: accents and punctuation are stripped, case is
 * folded and common look-alikes are mapped to Latin. Defence-in-depth only. Moderation (Stage 4)
 * is the authoritative gate, since the stored contributor id is already the anonymous principal.
 */
function nameSkeleton(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/./gu, (ch) => CONFUSABLE_TO_LATIN.get(ch) ?? ch)
    .replace(/[^\p{L}]/gu, "");
}

const RESERVED_SKELETONS = new Set(RESERVED_CONTRIBUTOR_NAMES.map(nameSkeleton));

function isReservedContributorName(name: string): boolean {
  return RESERVED_SKELETONS.has(nameSkeleton(name));
}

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
  "Faith & Worship": "place",
  "Migration & Settlement": "event",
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
  const name = input.contributorName;
  const contributor: ContributorRecord =
    name && !isReservedContributorName(name)
      ? { id: opts.newContributorId, displayName: name }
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
    await client.query("rollback").catch((rollbackErr: unknown) => {
      log("error", "transaction rollback failed", errorFields(rollbackErr));
    });
    throw err;
  }
}

// Connection-level and transient SQLSTATEs (class 08 connection, 57P01 admin shutdown, 53300
// too many connections) plus socket-level codes. Everything else is a permanent error or a bug.
const TRANSIENT_CODES = new Set(["08006", "57P01", "53300", "ECONNRESET", "EPIPE", "ETIMEDOUT"]);

function isTransient(e: unknown): boolean {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === "string" && TRANSIENT_CODES.has(code);
}

/** Only genuine availability failures become DbUnavailableError; permanent errors pass through unchanged. */
function classifyWriteError(e: unknown): unknown {
  if (e instanceof DbUnavailableError) return e;
  if (isTransient(e)) return new DbUnavailableError(e instanceof Error ? e.message : String(e));
  return e;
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
    let client: PoolClient;
    try {
      client = await pool.connect();
    } catch (e) {
      throw new DbUnavailableError(e instanceof Error ? e.message : String(e));
    }
    try {
      const result = await writeSubmission(client, records);
      client.release();
      return result;
    } catch (e) {
      // Passing the error destroys the client, so a connection in an unknown state is never reused.
      client.release(e instanceof Error ? e : new Error(String(e)));
      throw classifyWriteError(e);
    }
  } finally {
    await pool.end().catch((e: unknown) => {
      log("error", "pool end failed", errorFields(e));
    });
  }
}
