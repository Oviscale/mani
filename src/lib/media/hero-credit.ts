/**
 * The hero image's own credit record.
 *
 * The node page builds its gallery list by dropping the entry whose url IS the
 * hero, so the one record carrying the hero's source page was filtered out before
 * anything could render it: the hero showed a caption and a credit and no link to
 * where the picture came from.
 *
 * That was tolerable while every image came from Wikimedia. It is not tolerable
 * for the "attributed" licence class added on 2 January 2027, where an image is
 * publishable precisely BECAUSE it carries a citation to the page it came from.
 * An attributed hero with no visible source is the one thing that class must not
 * produce.
 *
 * Pure, so it is tested without a database or a render.
 */

export interface GalleryEntry {
  url?: string | null;
  source_url?: string | null;
  attribution?: string | null;
  license?: string | null;
  caption?: string | null;
}

export interface HeroCredit {
  /** The source page, only when it is a safe http(s) URL. */
  sourceUrl: string | null;
  attribution: string | null;
  license: string | null;
}

/** http and https only: a credit link is rendered as an anchor a reader clicks. */
const safeHttpUrl = (value: unknown): string | null => {
  if (typeof value !== "string" || value.trim() === "") return null;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  } catch {
    return null;
  }
};

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

/**
 * The gallery entry for `mediaUrl`, read for its citation and credit.
 *
 * Matched on the URL, never on position: the first gallery row must not lend the
 * hero a citation that belongs to a different photograph.
 */
export function heroCredit(mediaUrl: string | null | undefined, gallery: unknown): HeroCredit {
  const none: HeroCredit = { sourceUrl: null, attribution: null, license: null };
  if (typeof mediaUrl !== "string" || mediaUrl.trim() === "") return none;
  if (!Array.isArray(gallery)) return none;
  const hit = (gallery as GalleryEntry[]).find(
    (g) => g && typeof g.url === "string" && g.url === mediaUrl,
  );
  if (!hit) return none;
  return {
    sourceUrl: safeHttpUrl(hit.source_url),
    attribution: text(hit.attribution),
    license: text(hit.license),
  };
}
