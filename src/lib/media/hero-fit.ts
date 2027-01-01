/**
 * Whether the hero should crop an image to fill its box, or sit the whole image
 * inside it.
 *
 * The hero fills a box that is about 1440x560 CSS pixels at the widest desktop
 * layout (`globals.css`: `.nd-hero { height: min(62vh, 560px) }`) and crops to it
 * with `object-fit: cover`.
 *
 * Commons UPSCALES on request, which is the opposite of what this comment said
 * until it was checked at the wire on 1 January 2027. Asking the thumbnail service
 * for `1920px-Wunmi_Mosaku.jpg`, whose original is 149x302, returns a real
 * 1920x3892 JPEG of 587,103 bytes: a 12.9x interpolation, not a refusal. So the
 * blur is baked in by Commons rather than applied by the browser, and the page was
 * downloading half a megabyte to show 149 pixels of detail. Both facts point the
 * same way, which is why the wrong reason went unnoticed: the image still looks
 * stretched and is still the wrong thing to crop to a 1440x560 fill.
 *
 * Measured on 1 January 2027 over the 203 approved images whose intrinsic size the
 * Commons API returned: 101 are scaled up at all, 59 by more than 2x, 17 by more
 * than 3x, 7 by more than 5x. The worst, `wunmi-mosaku` at 149x302, is scaled 9.66x
 * and is visibly blocky on the live page; `mike-summerbee` at 464x683 crops to a
 * shirt with no face in it.
 *
 * 2x is the limit because that is where a stretched raster stops reading as a
 * photograph on an ordinary display. Past it the image is shown whole instead.
 */
export const HERO_BOX = { width: 1440, height: 560 };
export const HERO_MAX_UPSCALE = 2;

/** A usable intrinsic dimension: a finite, positive number. */
function usable(n: number | null | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

/**
 * How much `object-fit: cover` would have to scale an image of this size up to
 * fill the hero box. Below 1 the image is larger than the box and is scaled down,
 * which costs nothing.
 */
export function heroUpscale(
  width: number | null | undefined,
  height: number | null | undefined,
): number | null {
  if (!usable(width) || !usable(height)) return null;
  return Math.max(HERO_BOX.width / width, HERO_BOX.height / height);
}

export function heroFit(
  width: number | null | undefined,
  height: number | null | undefined,
): "cover" | "contain" {
  const scale = heroUpscale(width, height);
  // An unknown size keeps today's behaviour on purpose: containing an image that
  // might be 4000px wide would letterbox a good photograph to avoid a fault it does
  // not have. One of the 204 approved images has no resolved size.
  if (scale === null) return "cover";
  return scale > HERO_MAX_UPSCALE ? "contain" : "cover";
}
