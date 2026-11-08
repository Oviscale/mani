// Per-client limit on public submissions. Best-effort and per serverless instance (see rate-limit.ts).
import { RateLimiter } from "@/lib/http/rate-limit";

/** Five submissions per client per ten minutes. */
export const SUBMIT_RATE = { limit: 5, windowMs: 10 * 60_000 } as const;

export function createSubmitLimiter(): RateLimiter {
  return new RateLimiter({ limit: SUBMIT_RATE.limit, windowMs: SUBMIT_RATE.windowMs });
}

export type SubmitDecision =
  | { ok: true }
  | { ok: false; status: 429; retryAfterSec: number; headers: Record<string, string> };

export function submitRateDecision(limiter: RateLimiter, key: string, now: number = Date.now()): SubmitDecision {
  const r = limiter.check(key, now);
  if (r.allowed) return { ok: true };
  return {
    ok: false,
    status: 429,
    retryAfterSec: r.retryAfterSec,
    headers: { "retry-after": String(r.retryAfterSec) },
  };
}
