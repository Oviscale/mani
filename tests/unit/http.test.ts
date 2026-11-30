import { describe, expect, it } from "vitest";
import { constantTimeEqual, checkBearer } from "@/lib/http/auth";
import { RateLimiter, clientIp } from "@/lib/http/rate-limit";
import { buildCsp, securityHeaders, sanitizeRequestId } from "@/lib/http/security-headers";

describe("constantTimeEqual", () => {
  it("returns true for equal strings", () => {
    expect(constantTimeEqual("abcdefghijklmnop", "abcdefghijklmnop")).toBe(true);
  });

  it("returns false for different strings of equal length", () => {
    expect(constantTimeEqual("abcdefghijklmnop", "abcdefghijklmnoq")).toBe(false);
  });

  it("returns false for strings of different length without throwing", () => {
    expect(constantTimeEqual("abc", "abcd")).toBe(false);
  });

  it("returns false for an empty candidate", () => {
    expect(constantTimeEqual("", "secret")).toBe(false);
  });
});

describe("checkBearer", () => {
  const secret = "s".repeat(32);

  it("returns 503 when the secret is unset (fails closed)", () => {
    expect(checkBearer(`Bearer ${secret}`, undefined)).toEqual({ ok: false, status: 503 });
  });

  it("returns 503 when the secret is empty", () => {
    expect(checkBearer(`Bearer ${secret}`, "")).toEqual({ ok: false, status: 503 });
  });

  it("returns 401 when the header is missing", () => {
    expect(checkBearer(null, secret)).toEqual({ ok: false, status: 401 });
  });

  it("returns 401 for a wrong secret", () => {
    expect(checkBearer("Bearer nope", secret)).toEqual({ ok: false, status: 401 });
  });

  it("returns 401 for a non-bearer scheme", () => {
    expect(checkBearer(`Basic ${secret}`, secret)).toEqual({ ok: false, status: 401 });
  });

  it("accepts the correct bearer secret", () => {
    expect(checkBearer(`Bearer ${secret}`, secret)).toEqual({ ok: true });
  });
});

describe("RateLimiter", () => {
  it("allows requests up to the limit within a window", () => {
    const rl = new RateLimiter({ limit: 3, windowMs: 1000 });
    expect([1, 2, 3].map(() => rl.check("ip", 0).allowed)).toEqual([true, true, true]);
  });

  it("blocks the request one above the limit and sets retry-after", () => {
    const rl = new RateLimiter({ limit: 3, windowMs: 1000 });
    for (let i = 0; i < 3; i++) rl.check("ip", 0);
    expect(rl.check("ip", 10)).toMatchObject({ allowed: false, retryAfterSec: 1 });
  });

  it("resets after the window passes", () => {
    const rl = new RateLimiter({ limit: 1, windowMs: 1000 });
    rl.check("ip", 0);
    expect(rl.check("ip", 1000).allowed).toBe(true);
  });

  it("tracks keys independently", () => {
    const rl = new RateLimiter({ limit: 1, windowMs: 1000 });
    rl.check("a", 0);
    expect(rl.check("b", 0).allowed).toBe(true);
  });

  it("bounds memory by evicting when maxKeys is exceeded", () => {
    const rl = new RateLimiter({ limit: 1, windowMs: 1000, maxKeys: 2 });
    ["a", "b", "c"].forEach((k) => rl.check(k, 0));
    expect(rl.size).toBeLessThanOrEqual(2);
  });
});

describe("clientIp", () => {
  it("uses the first address in x-forwarded-for", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" }))).toBe("203.0.113.5");
  });

  it("falls back to x-real-ip", () => {
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.7" }))).toBe("198.51.100.7");
  });

  it("returns 'unknown' when no header is present", () => {
    expect(clientIp(new Headers())).toBe("unknown");
  });
});

describe("security headers", () => {
  const h = securityHeaders("bm9uY2U=", false);

  it.each([
    ["strict-transport-security", /max-age=63072000; includeSubDomains; preload/],
    ["x-content-type-options", /^nosniff$/],
    ["referrer-policy", /^strict-origin-when-cross-origin$/],
    ["permissions-policy", /camera=\(\)/],
    ["x-frame-options", /^DENY$/],
  ])("sets %s", (name, re) => {
    expect(h[name as string]).toMatch(re as RegExp);
  });

  it("sets a CSP with the nonce, frame-ancestors none and object-src none", () => {
    const csp = buildCsp("bm9uY2U=", false);
    expect(csp).toContain("'nonce-bm9uY2U='");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
  });

  it("does not allow unsafe-eval in production", () => {
    expect(buildCsp("n", false)).not.toContain("unsafe-eval");
  });

  it("allows reviewed Wikimedia images but no wildcard image host", () => {
    const csp = buildCsp("n", false);
    expect(csp).toContain("img-src 'self' data: https://upload.wikimedia.org");
    expect(csp).not.toContain("img-src * ");
    expect(csp).not.toMatch(/img-src[^;]*\*/);
  });
});

describe("sanitizeRequestId", () => {
  it("keeps a well-formed id", () => {
    expect(sanitizeRequestId("abc-123-DEF-456")).toBe("abc-123-DEF-456");
  });

  it.each([null, "", "short", "has spaces in it", "x".repeat(65), "<script>alert(1)</script>"])(
    "rejects %s",
    (v) => {
      expect(sanitizeRequestId(v as string | null)).toBeNull();
    },
  );
});
