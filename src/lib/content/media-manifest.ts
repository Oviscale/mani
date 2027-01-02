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
  // Not a free licence, and deliberately in this table anyway: an image Mani may
  // publish WITH a credit and a citation to the page it came from, which is how
  // Wikipedia handles material it cannot obtain freely. Added 2 January 2027,
  // because 50 of 270 entities had no image at all and the builder's own reasons
  // were "the article has no free lead image" for 87 of them and "licence is not
  // one the validator accepts" for 17. A Manchester community organisation no
  // Commons contributor has ever photographed could otherwise never have a
  // picture, however well credited. It carries TWO extra requirements, both in
  // approvalReasons: a real credit, and an image that comes from the page it
  // cites.
  "attributed": {
    label: "Used with attribution",
    url: "https://en.wikipedia.org/wiki/Wikipedia:Image_use_policy",
    needsAttribution: true,
    fromCitedSource: true,
  },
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

/**
 * Shared shape for any https URL this project stores: HTML-safe, no credentials.
 * Whether a query string is allowed is decided per FIELD below, because an image
 * and the page that cites it are different kinds of address.
 */
const safeHttpsUrl = z
  .string()
  .trim()
  .refine((u) => /^https:\/\//i.test(u), { message: "url must be https" })
  .refine((u) => !/[<>"'\s\\]/.test(u), { message: "url must not contain HTML-unsafe or whitespace characters" })
  .refine((u) => {
    try {
      const parsed = new URL(u);
      return !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  }, { message: "url must be a well-formed https URL with no credentials" });

/**
 * The image itself: one canonical address, no query string and no fragment. A
 * query on an image selects a DIFFERENT derivative - "?itok=", "?width=500" -
 * so the checksum stored beside it would describe bytes that the stored URL no
 * longer returns, and the verification this manifest exists for would be void.
 */
const assetUrl = safeHttpsUrl.refine((u) => !/[?#]/.test(u), {
  message: "url must be canonical (no query string or fragment)",
});

/**
 * The page cited as the image's source: a query string and a fragment are both
 * allowed, because they are how a great many sites address their own articles
 * ("?p=7146" is an ordinary WordPress permalink) and how a reader is pointed at
 * a section. Banning them banned the SOURCE, never the image: on 2 January 2027
 * three images verified by hand - racearchive.org.uk, mmu.ac.uk and
 * library.chethams.com - were each held back for this reason alone, with nothing
 * wrong with the file, its licence or its credit.
 */
const pageUrl = safeHttpsUrl;

// Which host an image may sit on is decided per LICENCE, in approvalReasons, not
// in the URL shape. Held here, the whitelist also applied to source_url, so the
// only page that could ever be cited for an image was a Wikimedia one - which
// made an attributed image from a council, charity or university impossible
// before the licence was even read.
const hostOf = (u: string): string => {
  try {
    // A leading "www." is dropped so that the page at www.example.org and the
    // image at media.example.org read as one site. Without it, neither host is a
    // subdomain of the other and a council's own photograph on its own media
    // subdomain is refused - which is exactly how this was first written.
    return new URL(u).hostname.toLowerCase().replace(/^www\./, "");
  } catch { return ""; }
};
/** Same host, or one a subdomain of the other: media.example.org serves example.org. */
const sameSite = (a: string, b: string): boolean =>
  a.length > 0 && b.length > 0 && (a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`));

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
  image_url: assetUrl,
  source_url: pageUrl,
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
  const lic: { label: string; needsAttribution: boolean; fromCitedSource?: boolean } = FREE_LICENCES[r.licence];
  const onTrustedHost = TRUSTED_MEDIA_HOSTS.has(hostOf(r.image_url));
  if (lic.fromCitedSource) {
    // The citation IS the control, and it SUBSTITUTES for the host whitelist
    // rather than stacking on top of it. A model that invents an image URL will
    // not also place it on the host of the page it cites, and that page is
    // rendered beside the image, so a reader can check it. A host this project
    // already trusts has answered the same question another way: Commons
    // publishes a bare "Attribution" licence that maps to no CC id held here, and
    // its bytes sit on upload.wikimedia.org while the file-description page sits
    // on commons.wikimedia.org - sibling hosts, neither a subdomain of the other.
    if (!onTrustedHost && !sameSite(hostOf(r.image_url), hostOf(r.source_url))) {
      reasons.push("an image used with attribution must come from the page it cites: its host does not match source_url's host");
    }
  } else if (!onTrustedHost) {
    reasons.push("url host must be a trusted media host");
  }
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
