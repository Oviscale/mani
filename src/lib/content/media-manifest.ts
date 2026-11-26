// Media and source manifest: a vetted, licence-safe layer between external open
// sources and Mani's published media_* fields. Nothing here fetches or uploads;
// it validates declared records so only provably-attributable media is marked
// publishable. Rules enforced in code (not trusted to reviewers):
//   - every URL is http(s) and canonical (no query/tracking parameters);
//   - only free/open licences are accepted; attribution licences REQUIRE attribution;
//   - a record is only "approved" with alt text, checksum, licence, attribution
//     (where the licence needs it), a source page, and a retrieval date;
//   - anything failing an approval rule is quarantined with a reason, never dropped
//     silently and never auto-published.
// This codifies CON-2 (no invented image URLs), SEC-MED-1/2 (metadata-first,
// unreviewed media stays unavailable) and the Phase 4 TASK-4-2 manifest contract.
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
  "cc-by-sa-4.0": { label: "CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/", needsAttribution: true },
} as const;

export type LicenceId = keyof typeof FREE_LICENCES;
export const isFreeLicence = (v: string): v is LicenceId => Object.prototype.hasOwnProperty.call(FREE_LICENCES, v);

/** A URL that is https/http and carries no query or fragment (canonical, no tracking). */
const canonicalUrl = z
  .string()
  .trim()
  .url()
  .refine((u) => /^https?:\/\//i.test(u), { message: "url must be http(s)" })
  .refine((u) => !/[?#]/.test(u), { message: "url must be canonical (no query string or fragment)" })
  .refine((u) => !/[<>"']/.test(u), { message: "url must not contain HTML-unsafe characters" });

const hexChecksum = z.object({
  algorithm: z.enum(["sha1", "sha256"]),
  value: z.string().regex(/^[0-9a-f]+$/i, "checksum must be lowercase/uppercase hex"),
});

/** A declared manifest record, before validation decides if it may be published. */
export const MediaRecord = z.object({
  id: z.string().min(1),
  subject: z.string().min(1), // what the image depicts, plain text
  category: z.string().min(1), // one of Mani's twenty categories
  image_url: canonicalUrl, // direct file URL
  source_url: canonicalUrl, // provenance: the describing page (e.g. Commons File: page)
  checksum: hexChecksum.optional(),
  mime: z.string().regex(/^image\/[a-z0-9.+-]+$/i).optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  bytes: z.number().int().positive().optional(),
  licence: z.string().min(1),
  author: z.string().trim().optional(),
  attribution: z.string().trim().optional(), // explicit attribution string if the source gives one
  caption: z.string().trim().min(1),
  alt: z.string().trim().optional(),
  retrieval_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "retrieval_date must be YYYY-MM-DD").optional(),
  source_quality: z.enum(["primary", "secondary", "community"]).default("community"),
});
export type MediaRecord = z.infer<typeof MediaRecord>;

export type ReviewState = "approved" | "quarantined";
export interface ReviewedRecord {
  record: MediaRecord;
  state: ReviewState;
  reasons: string[]; // why it was quarantined (empty when approved)
  /** The attribution line to display; derived from attribution || author for BY/BY-SA. */
  attribution_line: string | null;
  licence_label: string;
  licence_url: string | null;
}

export interface ManifestResult {
  approved: ReviewedRecord[];
  quarantined: ReviewedRecord[];
  invalid: { index: number; errors: string[] }[]; // failed schema parse entirely
}

/** Approval rules beyond schema shape. Returns the reasons a record cannot be published. */
function approvalReasons(r: MediaRecord): string[] {
  const reasons: string[] = [];
  if (!isFreeLicence(r.licence)) {
    reasons.push(`licence "${r.licence}" is not a recognised free/open licence`);
    return reasons; // nothing non-free is publishable; stop here
  }
  const lic = FREE_LICENCES[r.licence];
  if (!r.alt || r.alt.length < 4) reasons.push("alt text is required (min 4 chars) before publication");
  if (!r.checksum) reasons.push("checksum is required so the file can be verified");
  if (!r.retrieval_date) reasons.push("retrieval_date is required for provenance");
  if (lic.needsAttribution && !r.attribution && !r.author) {
    reasons.push(`licence ${lic.label} requires attribution, but neither attribution nor author is set`);
  }
  return reasons;
}

function attributionLine(r: MediaRecord): string | null {
  if (!isFreeLicence(r.licence)) return null;
  const lic = FREE_LICENCES[r.licence];
  if (!lic.needsAttribution) return r.attribution ?? r.author ?? null;
  const who = r.attribution ?? r.author ?? null;
  return who ? `${who} — ${lic.label}` : null;
}

/** Validate a raw manifest array into approved / quarantined / invalid buckets. */
export function validateManifest(raw: unknown): ManifestResult {
  const out: ManifestResult = { approved: [], quarantined: [], invalid: [] };
  if (!Array.isArray(raw)) {
    out.invalid.push({ index: -1, errors: ["manifest must be an array"] });
    return out;
  }
  raw.forEach((entry, index) => {
    const parsed = MediaRecord.safeParse(entry);
    if (!parsed.success) {
      out.invalid.push({ index, errors: parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`) });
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
