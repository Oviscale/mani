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
export function commonsThumb(url: string | null | undefined, width: number): string {
  if (!url) return "";
  const w = Math.max(1, Math.round(width || 0));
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
