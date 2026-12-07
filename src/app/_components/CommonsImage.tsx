/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useRef, useState } from "react";
import { displaySrc, imageFailed } from "@/lib/media/thumb";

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
}: {
  original: string | null;
  width: number;
  alt: string;
  eager?: boolean;
  className?: string;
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
  const src = displaySrc(original, width, failed);
  if (!src) return null;
  return (
    <img
      ref={ref}
      src={src}
      alt={alt}
      className={className}
      decoding="async"
      loading={eager ? "eager" : "lazy"}
      onError={() => setFailed(true)}
    />
  );
}
