import { describe, expect, it } from "vitest";
import { BodyTooLargeError, readJsonCapped, readTextCapped } from "@/lib/http/body-limit";

/** Build a Request whose body streams `text` in small chunks, optionally lying
 *  about or omitting Content-Length, to exercise both guard paths. */
function streamingRequest(text: string, opts: { contentLength?: string | null } = {}): Request {
  const bytes = new TextEncoder().encode(text);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 8) controller.enqueue(bytes.slice(i, i + 8));
      controller.close();
    },
  });
  const headers = new Headers();
  const cl = "contentLength" in opts ? opts.contentLength : String(bytes.length);
  if (cl !== null && cl !== undefined) headers.set("content-length", cl);
  return new Request("https://example.test/api", { method: "POST", body: stream, headers, duplex: "half" } as RequestInit & { duplex: "half" });
}

describe("readTextCapped / readJsonCapped", () => {
  it("returns the body when under the cap", async () => {
    const r = streamingRequest('{"a":1}');
    expect(await readTextCapped(r, 1024)).toBe('{"a":1}');
  });

  it("rejects early on an oversized Content-Length, before reading the stream", async () => {
    const r = streamingRequest("x".repeat(100), { contentLength: "999999" });
    await expect(readTextCapped(r, 50)).rejects.toBeInstanceOf(BodyTooLargeError);
  });

  it("rejects by streamed byte count when Content-Length is absent (chunked)", async () => {
    const r = streamingRequest("x".repeat(200), { contentLength: null });
    await expect(readTextCapped(r, 50)).rejects.toBeInstanceOf(BodyTooLargeError);
  });

  it("does not reject a lying-small Content-Length — the stream count still enforces the cap", async () => {
    const r = streamingRequest("x".repeat(200), { contentLength: "10" });
    await expect(readTextCapped(r, 50)).rejects.toBeInstanceOf(BodyTooLargeError);
  });

  it("parses JSON under the cap and returns undefined for an empty body", async () => {
    expect(await readJsonCapped(streamingRequest('{"ok":true}'), 1024)).toEqual({ ok: true });
    expect(await readJsonCapped(streamingRequest(""), 1024)).toBeUndefined();
  });

  it("throws SyntaxError for malformed JSON under the cap", async () => {
    await expect(readJsonCapped(streamingRequest("{not json"), 1024)).rejects.toBeInstanceOf(SyntaxError);
  });

  it("preserves multi-byte UTF-8 across chunk boundaries", async () => {
    const text = JSON.stringify({ city: "Mánchéster — café ✓".repeat(3) });
    expect(await readJsonCapped(streamingRequest(text), 4096)).toEqual(JSON.parse(text));
  });
});
