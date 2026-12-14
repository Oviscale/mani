// One rule for any URL that leaves the database and reaches a reader or a
// crawler: http or https only, and never with embedded credentials.

/** The normalised href of a safe http(s) URL, or null for anything else. */
export function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
