export function buildCsp(nonce: string, isDev: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self'${isDev ? " 'unsafe-inline'" : ` 'nonce-${nonce}'`}`,
    // upload.wikimedia.org is the one external image host: reviewed, licence-safe
    // Creative Commons media approved through the media-manifest validator. No wildcard.
    "img-src 'self' data: https://upload.wikimedia.org",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export function securityHeaders(nonce: string, isDev: boolean): Record<string, string> {
  return {
    "content-security-policy": buildCsp(nonce, isDev),
    "strict-transport-security": "max-age=63072000; includeSubDomains; preload",
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    // interest-cohort was removed in 2026: Chrome dropped FLoC, no longer
    // recognises the feature, and logs "Unrecognized feature" for it on every
    // response. Opting out of an API that no longer exists costs a warning on
    // every page, which is exactly where a real warning gets missed.
    "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "x-frame-options": "DENY",
    "cross-origin-opener-policy": "same-origin",
  };
}

/** Accept an upstream request ID only if it is a plain token; otherwise the proxy generates one. */
export function sanitizeRequestId(value: string | null): string | null {
  return value && /^[A-Za-z0-9_-]{8,64}$/.test(value) ? value : null;
}
