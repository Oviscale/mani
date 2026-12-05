// Request body size cap. App Router route handlers do NOT inherit the old pages
// 4MB bodyParser limit, so `await request.json()` will read an arbitrarily large
// body into memory before any field validation runs. This reads the body as a
// stream and aborts the moment the byte count passes the cap, so an oversized or
// unbounded (chunked, no Content-Length) body never fully loads. A cheap
// Content-Length pre-check rejects the obvious case before a single byte is read.

export class BodyTooLargeError extends Error {
  constructor(public readonly limit: number) {
    super(`request body exceeds ${limit} bytes`);
    this.name = "BodyTooLargeError";
  }
}

/**
 * Read a request body as text, never buffering more than `maxBytes`. Throws
 * BodyTooLargeError if the declared Content-Length or the streamed byte count
 * exceeds the cap. Returns "" for an empty body.
 */
export async function readTextCapped(request: Request, maxBytes: number): Promise<string> {
  const declared = request.headers.get("content-length");
  if (declared !== null) {
    const n = Number(declared);
    if (Number.isFinite(n) && n > maxBytes) throw new BodyTooLargeError(maxBytes);
  }

  const body = request.body;
  if (!body) return await request.text(); // no stream (e.g. test shim); text() is already small here

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) throw new BodyTooLargeError(maxBytes);
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  const joined = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    joined.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(joined);
}

/** Read and JSON-parse a request body under a byte cap. Throws BodyTooLargeError
 *  past the cap, or SyntaxError for malformed JSON (callers map both to 4xx). */
export async function readJsonCapped(request: Request, maxBytes: number): Promise<unknown> {
  const text = await readTextCapped(request, maxBytes);
  if (text.trim() === "") return undefined;
  return JSON.parse(text);
}

/** Byte caps per endpoint. Submissions hold a handful of short fields; MCP and
 *  moderation bodies are smaller still. All far above any legitimate payload. */
export const BODY_LIMITS = {
  submit: 64 * 1024,
  mcp: 32 * 1024,
  moderation: 16 * 1024,
} as const;
