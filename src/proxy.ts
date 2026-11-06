// Request-level concerns only: security headers, request ID, best-effort rate limit on /api/*.
// No data fetching and no auth here (Next.js Proxy docs).
import { NextResponse, type NextRequest } from "next/server";
import { RateLimiter, clientIp } from "@/lib/http/rate-limit";
import { sanitizeRequestId, securityHeaders } from "@/lib/http/security-headers";

// Per instance, in memory: best-effort only. Serverless instances do not share this state.
const limiter = new RateLimiter({ limit: 60, windowMs: 60_000, maxKeys: 5_000 });

export function proxy(request: NextRequest) {
  const requestId = sanitizeRequestId(request.headers.get("x-request-id")) ?? crypto.randomUUID();
  const nonce = btoa(crypto.randomUUID());
  const headers = securityHeaders(nonce, process.env.NODE_ENV === "development");
  const path = request.nextUrl.pathname;

  if (path.startsWith("/api/") && !path.startsWith("/api/cron/")) {
    const r = limiter.check(clientIp(request.headers));
    if (!r.allowed) {
      const res = NextResponse.json({ error: "rate_limited", requestId }, { status: 429 });
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      res.headers.set("retry-after", String(r.retryAfterSec));
      res.headers.set("x-request-id", requestId);
      return res;
    }
  }

  const forwarded = new Headers(request.headers);
  forwarded.set("x-request-id", requestId);
  forwarded.set("x-nonce", nonce);
  forwarded.set("content-security-policy", headers["content-security-policy"]!);
  const res = NextResponse.next({ request: { headers: forwarded } });
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  res.headers.set("x-request-id", requestId);
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
