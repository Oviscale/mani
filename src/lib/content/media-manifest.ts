// Media and source manifest: a vetted, licence-safe layer between external open
// sources and Mani's published media_* fields. Nothing here fetches or uploads;
// it validates DECLARED records so only attributable, licence-safe media is marked
// publishable. "Approved" means the declaration is internally consistent and safe to
// render — it does NOT by itself prove the checksum matches the real file; a separate
// fetch-and-hash step (not in this slice) does that. Rules enforced in code:
//   - URLs are https, canonical (no query/fragment/credentials), and from a trusted
//     media host (codifies CON-2: no invented/arbitrary image URLs);
//   - only free/open licences; attribution licences REQUIRE a real (non-blank,
//     non-placeholder, HTML-free) attribution or author;
//   - a record is "approved" only with alt text, a well-formed checksum, a real
//     (non-future) retrieval date, and a source page;
//   - anything failing a rule is quarantined with a reason, never dropped or auto-published.
import { z } from "zod";

/** Free/open licences Mani will publish. Machine ids match Wikimedia `extmetadata.License`. */
export const FREE_LICENCES = {
  "pd": { label: "Public domain", url: "https://en.wikipedia.org/wiki/Public_domain", needsAttribution: false },
  "cc0": { label: "CC0 1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/", needsAttribution: false },
  "cc-by-2.0": { label: "CC BY 2.0", url: "https://creativecommons.org/licenses/by/2.0/", needsAttribution: true },
  "cc-by-3.0": { label: "CC BY 3.0", url: "https://creativecommons.org/licenses/by/3.0/", needsAttribution: true },
  "cc-by-4.0": { label: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/", needsAttribution: true },
  "cc-by-sa-2.0": { label: "CC BY-SA 2.0", url: "https://creativecommons.org/licenses/by-sa/2.0/", needsAttribution: true },
  "cc-by-sa-3.0": { label: "CC BY-SA 3.0", url: "https://creativecommons.org/licenses/by-sa/3.0/", needsAttribution: true },
  "cc-by-sa-3.0-de": { label: "CC BY-SA 3.0 DE", url: "https://creativecommons.org/licenses/by-sa/3.0/de/", needsAttribution: true },
  "cc-by-sa-4.0": { label: "CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/", needsAttribution: true },
} as const;

export type LicenceId = keyof typeof FREE_LICENCES;
export const isFreeLicence = (v: string): v is LicenceId =>
  Object.prototype.hasOwnProperty.call(FREE_LICENCES, v);

/** Hosts media may come from. Enforcing this is how "no invented image URLs" is real. */
export const TRUSTED_MEDIA_HOSTS = new Set<string>([
  "upload.wikimedia.org",
  "commons.wikimedia.org",
  "en.wikipedia.org",
  // geograph.org.uk is deliberately absent. It serves no image: measured on
  // 2027-01-01, /stamp.php?id=N answers 403 and /photo/N.jpg answers text/html.
  // Geograph's photographs reach this project through their Wikimedia Commons
  // mirrors, filenames ending "- geograph.org.uk - <id>.jpg", which are on
  // upload.wikimedia.org and carry the same photographer and CC BY-SA 2.0 terms.
]);

/** Attribution/author placeholders that are not real attribution. */
const PLACEHOLDER_AUTHORS = new Set(["", "unknown", "unknown author", "anonymous", "n/a", "none"]);

const nonBlank = (s: string | undefined): s is string => typeof s === "string" && s.trim().length > 0;
const hasHtml = (s: string) => /[<>]/.test(s);
const isRealAttribution = (s: string | undefined): s is string =>
  nonBlank(s) && !PLACEHOLDER_AUTHORS.has(s.trim().toLowerCase()) && !hasHtml(s);

/** https, canonical (no query/fragment/credentials), HTML-safe, on a trusted host. */
const canonicalUrl = z
  .string()
  .trim()
  .refine((u) => /^https:\/\//i.test(u), { message: "url must be https" })
  .refine((u) => !/[?#]/.test(u), { message: "url must be canonical (no query string or fragment)" })
  .refine((u) => !/[<>"'\s\\]/.test(u), { message: "url must not contain HTML-unsafe or whitespace characters" })
  .refine((u) => {
    try {
      const parsed = new URL(u);
      if (parsed.username || parsed.password) return false;
      return TRUSTED_MEDIA_HOSTS.has(parsed.hostname);
    } catch {
      return false;
    }
  }, { message: "url host must be a trusted media host" });

const CHECKSUM_LEN: Record<string, number> = { sha1: 40, sha256: 64 };
const hexChecksum = z
  .object({
    algorithm: z.enum(["sha1", "sha256"]),
    value: z.string().regex(/^[0-9a-f]+$/i, "checksum must be hex"),
  })
  .refine((c) => c.value.length === CHECKSUM_LEN[c.algorithm], {
    message: "checksum length must match its algorithm (sha1=40, sha256=64 hex chars)",
  });

/** A real calendar date in the past or today (not malformed, not future). */
const pastDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD")
  .refine((d) => {
    const t = Date.parse(d + "T00:00:00Z");
    if (Number.isNaN(t)) return false;
    // round-trip guard: Date.parse accepts 2026-02-31 and rolls it over, so compare back
    if (new Date(t).toISOString().slice(0, 10) !== d) return false;
    return t <= Date.now();
  }, { message: "date must be a real calendar date, not in the future" });

const plainText = (max = 400) =>
  z.string().trim().min(1).max(max).refine((s) => !hasHtml(s), { message: "must not contain HTML" });

/** A declared manifest record, before validation decides if it may be published. */
export const MediaRecord = z.object({
  id: z.string().min(1),
  subject: plainText(200),
  category: z.string().min(1),
  image_url: canonicalUrl,
  source_url: canonicalUrl,
  checksum: hexChecksum.optional(),
  mime: z.string().regex(/^image\/[a-z0-9.+-]+$/i).optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  bytes: z.number().int().positive().optional(),
  licence: z.string().min(1),
  author: plainText(300).optional(),
  attribution: plainText(300).optional(),
  caption: plainText(600),
  alt: plainText(600).optional(),
  retrieval_date: pastDate.optional(),
  source_quality: z.enum(["primary", "secondary", "community"]).default("community"),
});
export type MediaRecord = z.infer<typeof MediaRecord>;

export type ReviewState = "approved" | "quarantined";
export interface ReviewedRecord {
  record: MediaRecord;
  state: ReviewState;
  reasons: string[];
  attribution_line: string | null;
  licence_label: string;
  licence_url: string | null;
}

export interface ManifestResult {
  approved: ReviewedRecord[];
  quarantined: ReviewedRecord[];
  invalid: { index: number; id: string | null; errors: string[] }[];
}

/** Approval rules beyond schema shape. Returns the reasons a record cannot be published. */
function approvalReasons(r: MediaRecord): string[] {
  const reasons: string[] = [];
  if (!isFreeLicence(r.licence)) {
    reasons.push(`licence "${r.licence}" is not a recognised free/open licence`);
    return reasons;
  }
  const lic = FREE_LICENCES[r.licence];
  if (!nonBlank(r.alt) || r.alt.trim().length < 6) reasons.push("alt text is required (min 6 chars) before publication");
  if (!r.checksum) reasons.push("checksum is required so the file can be verified");
  if (!r.retrieval_date) reasons.push("retrieval_date is required for provenance");
  if (lic.needsAttribution && !isRealAttribution(r.attribution) && !isRealAttribution(r.author)) {
    reasons.push(`licence ${lic.label} requires real attribution, but neither a usable attribution nor author is set`);
  }
  return reasons;
}

function attributionLine(r: MediaRecord): string | null {
  if (!isFreeLicence(r.licence)) return null;
  const lic = FREE_LICENCES[r.licence];
  const who = isRealAttribution(r.attribution) ? r.attribution : isRealAttribution(r.author) ? r.author : null;
  if (!lic.needsAttribution) return who;
  // CC BY / BY-SA: name — Licence (source link rendered separately from source_url)
  return who ? `${who} · ${lic.label}` : null;
}

/** Validate a raw manifest array into approved / quarantined / invalid buckets. */
export function validateManifest(raw: unknown): ManifestResult {
  const out: ManifestResult = { approved: [], quarantined: [], invalid: [] };
  if (!Array.isArray(raw)) {
    out.invalid.push({ index: -1, id: null, errors: ["manifest must be an array"] });
    return out;
  }
  raw.forEach((entry, index) => {
    const parsed = MediaRecord.safeParse(entry);
    if (!parsed.success) {
      const id = entry && typeof entry === "object" && typeof (entry as { id?: unknown }).id === "string"
        ? (entry as { id: string }).id : null;
      out.invalid.push({ index, id, errors: parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`) });
      return;
    }
    const record = parsed.data;
    const reasons = approvalReasons(record);
    const lic = isFreeLicence(record.licence) ? FREE_LICENCES[record.licence] : null;
    const reviewed: ReviewedRecord = {
      record,
      state: reasons.length === 0 ? "approved" : "quarantined",
      reasons,
      attribution_line: attributionLine(record),
      licence_label: lic?.label ?? record.licence,
      licence_url: lic?.url ?? null,
    };
    (reasons.length === 0 ? out.approved : out.quarantined).push(reviewed);
  });
  return out;
}
