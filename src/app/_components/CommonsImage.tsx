/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useRef, useState } from "react";
import { clampWidths, commonsSrcSet, displaySrc, imageFailed } from "@/lib/media/thumb";

/**
 * A Commons image that renders a right-sized thumbnail but falls back to the full
 * original if the thumbnail fails to load. The onError handler is attached by React
 * (not an inline attribute), so it is compatible with the page's nonce CSP. SSR emits
 * the thumbnail src and the alt text, so crawlers and no-JS readers still get a real,
 * described image; interactive clients recover gracefully if the thumbnail 404s or is
 * throttled.
 */
export function CommonsImage({
  original,
  width,
  alt,
  eager = false,
  className,
  sizes,
  intrinsicWidth,
}: {
  original: string | null;
  width: number;
  alt: string;
  eager?: boolean;
  className?: string;
  /** CSS `sizes` hint pairing with the responsive srcset, e.g. "(max-width:640px) 45vw, 250px". */
  sizes?: string;
  /**
   * The original's own pixel width, when it is known. Commons upscales a thumbnail
   * rather than refusing one - a 149px original returns a real 1920x3892 JPEG of
   * 587 KB - so the ladder is clamped to widths the original can actually supply.
   */
  intrinsicWidth?: number | null;
}) {
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  // The thumbnail may have failed to load before React hydrated (an onError that
  // fired pre-hydration is never delivered). On mount, inspect the already-rendered
  // image: complete with a zero natural width means it failed, so fall back now.
  useEffect(() => {
    const img = ref.current;
    if (img && imageFailed(img.complete, img.naturalWidth)) setFailed(true);
  }, []);
  // The single `src` is clamped for the same reason as the ladder: asking Commons
  // for 960px of a 149px original returns 224 KB of interpolation, and a no-JS or
  // pre-hydration reader gets exactly this URL.
  // An empty clamped ladder means the original is narrower than every Commons bucket,
  // so no thumbnail of it is honest: serve the original itself, which is what the
  // `failed` path already does.
  const clamped = clampWidths([width], intrinsicWidth);
  const srcWidth = clamped.at(-1) ?? width;
  const src = displaySrc(original, srcWidth, failed || clamped.length === 0);
  if (!src) return null;
  // A small/medium/large ladder around the intended width lets a phone fetch a lighter
  // bucket than a desktop. Dropped once the thumbnail has failed — the fallback shows the
  // single original, with no srcset pointing back at the thumbnail that just 404'd.
  const srcSet = failed
    ? undefined
    : commonsSrcSet(original, clampWidths([Math.round(width / 2), width, width * 2], intrinsicWidth)) || undefined;
  return (
    <img
      ref={ref}
      src={src}
      srcSet={srcSet}
      sizes={srcSet ? sizes : undefined}
      alt={alt}
      className={className}
      decoding="async"
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : undefined}
      onError={() => setFailed(true)}
    />
  );
}
