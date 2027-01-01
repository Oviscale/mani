/**
 * Rewrites a canonical Wikimedia Commons file URL to the Commons thumbnail service at
 * a requested pixel width, so a page renders a right-sized image instead of the full
 * multi-megapixel original. The thumbnail is served from the SAME host
 * (upload.wikimedia.org), so it needs no Next image optimiser and stays within the
 * existing img-src CSP allow-list.
 *
 * Original:  https://upload.wikimedia.org/wikipedia/commons/1/12/File.jpg
 * Thumbnail: https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/File.jpg/800px-File.jpg
 *
 * Anything that is not a canonical Commons original (another host, an already-thumbnailed
 * URL, a blank or unparseable value) is returned unchanged — the caller always gets a
 * usable src back and never an exception.
 */
// Wikimedia Commons only renders thumbnails at the standard $wgThumbnailSteps bucket
// widths; any other width is rejected with HTTP 400 ("Use thumbnail sizes listed on
// https://w.wiki/GHai"). Snap a requested width UP to the nearest allowed bucket so the
// thumbnail service accepts it, falling back to the largest bucket for anything larger.
const COMMONS_THUMB_STEPS = [20, 40, 60, 120, 250, 330, 500, 960, 1280, 1920, 3840];
const COMMONS_THUMB_MAX = 3840;
function snapToCommonsBucket(width: number): number {
  const t = Math.max(1, Math.round(width || 0));
  return COMMONS_THUMB_STEPS.find((s) => s >= t) ?? COMMONS_THUMB_MAX;
}

/**
 * The largest bucket that does NOT exceed `cap`, or null when the original is narrower
 * than every bucket there is. Because `snapToCommonsBucket` rounds UP, a width is only
 * safe to request if the bucket it lands in still fits inside the original - so the
 * honest ceiling is a bucket at or below the original's width, never the width itself.
 */
function largestBucketWithin(cap: number): number | null {
  let best: number | null = null;
  for (const step of COMMONS_THUMB_STEPS) {
    if (step <= cap) best = step;
  }
  return best;
}

export function commonsThumb(url: string | null | undefined, width: number): string {
  if (!url) return "";
  const w = snapToCommonsBucket(width);
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  if (u.hostname !== "upload.wikimedia.org") return url;
  // Canonical original: /wikipedia/commons/<a>/<ab>/<file>. A /thumb/ path is already sized.
  const m = /^\/wikipedia\/commons\/([0-9a-f])\/([0-9a-f]{2})\/([^/]+)$/.exec(u.pathname);
  if (!m) return url;
  const [, a, ab, file] = m;
  if (!a || !ab || !file) return url;
  const isSvg = /\.svg$/i.test(file);
  const suffix = isSvg ? `${w}px-${file}.png` : `${w}px-${file}`;
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${a}/${ab}/${file}/${suffix}`;
}

/**
 * A responsive `srcset` string for a Commons original: one candidate per requested width,
 * each snapped to its allowed bucket (so every URL is one the thumbnail service accepts)
 * and tagged with the snapped width descriptor the browser uses to pick. Widths that snap
 * to the same bucket are de-duplicated (order preserved). Paired with a `sizes` attribute
 * this lets a phone fetch a 250px image where a desktop fetches 500px, instead of every
 * client downloading the largest. Returns "" for a missing original.
 */
export function commonsSrcSet(url: string | null | undefined, widths: number[]): string {
  if (!url) return "";
  const seen = new Set<number>();
  const parts: string[] = [];
  for (const w of widths) {
    const snapped = snapToCommonsBucket(w);
    if (seen.has(snapped)) continue;
    seen.add(snapped);
    parts.push(`${commonsThumb(url, snapped)} ${snapped}w`);
  }
  return parts.join(", ");
}

/**
 * The src a resilient image should display. Normally the thumbnail; once the thumbnail
 * has failed to load (`failed`), the original canonical URL instead. Wikimedia's
 * thumbnail renderer can refuse a request (e.g. a width at/over a small original, or
 * transient throttling); falling back to the original keeps the image visible in that
 * case, so thumbnailing can never regress display — worst case is the original that
 * was shown before.
 */
export function displaySrc(original: string | null | undefined, width: number, failed: boolean): string {
  if (!original) return "";
  return failed ? original : commonsThumb(original, width);
}

/**
 * Whether a rendered <img> has failed to load. A settled image that produced no pixels
 * (`complete` with a zero `naturalWidth`) has failed — this covers a thumbnail that
 * errored before React hydrated, where the `error` event was never delivered to an
 * onError handler. An image that is still loading (`complete` false) has NOT failed and
 * must not trigger an early fallback. CommonsImage uses this to decide the fallback.
 */
export function imageFailed(complete: boolean, naturalWidth: number): boolean {
  return complete && naturalWidth === 0;
}

/**
 * The widths it is honest to request for an original of a known intrinsic width.
 *
 * Commons UPSCALES a thumbnail rather than refusing one. Measured at the wire on
 * 1 January 2027 against `File:Wunmi Mosaku.jpg`, whose original is 149x302:
 * requesting 500px returned 500x1013 (94,629 bytes), 960px returned 960x1946
 * (224,297 bytes) and 1920px returned a real 1920x3892 JPEG of 587,103 bytes. None
 * of them carry more detail than the 149px original; the larger two are half a
 * megabyte of interpolation that also makes the image look sharper than it is.
 *
 * So a width whose bucket would exceed the original is dropped, and the largest bucket
 * that fits inside the original is offered in its place. The ceiling is a BUCKET, not
 * the original's own width: because the URL builder rounds up, offering a bare 149
 * would be served as the 250px bucket and upscale anyway. A 149px original is therefore
 * served at 120px - slightly smaller than the file, never larger than it.
 *
 * An unknown intrinsic width (null, zero, NaN) leaves the ladder alone: "not resolved"
 * is not "tiny", and clamping on a guess would shrink a good photograph.
 */
export function clampWidths(widths: number[], intrinsicWidth: number | null | undefined): number[] {
  const known = typeof intrinsicWidth === "number" && Number.isFinite(intrinsicWidth) && intrinsicWidth > 0;
  if (!known) return [...widths];
  const cap = Math.round(intrinsicWidth);
  const usable = widths.filter((w) => w > 0);
  // Compare the width Commons will actually serve, not the width asked for. The URL
  // builder snaps UP to a bucket, so a ladder capped at a bare 149 is still served as
  // the 250px bucket - 250x507 of interpolation from a 149px original. Keep a width
  // only when its own bucket fits inside the original.
  const kept = usable.filter((w) => snapToCommonsBucket(w) <= cap);
  // The ceiling is offered only when the ladder was actually constrained. Appending it
  // to a ladder that already fits would ask for a bucket at the original's full size -
  // for a 4000px photograph that is the 3840px bucket, a download nobody asked for.
  if (kept.length === usable.length && usable.length > 0) return [...new Set(usable)];
  const ceiling = largestBucketWithin(cap);
  // An original narrower than every bucket (under 20px) has no honest rendition at all.
  // The empty ladder drops the srcset, and CommonsImage then serves the original itself.
  if (ceiling === null) return [...new Set(kept)];
  return [...new Set([...kept, ceiling])];
}
