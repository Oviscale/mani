import { createHash, timingSafeEqual } from "node:crypto";

/** Constant-time string compare. Hashing first makes both inputs equal length, so length is not leaked by an early exit. */
export function constantTimeEqual(candidate: string, expected: string): boolean {
  const a = createHash("sha256").update(candidate, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b) && candidate.length === expected.length;
}

export type BearerCheck = { ok: true } | { ok: false; status: 401 | 503 };

/** Fails closed: 503 when the secret is not configured, 401 on any mismatch. */
export function checkBearer(authorization: string | null, secret: string | undefined): BearerCheck {
  if (!secret) return { ok: false, status: 503 };
  if (!authorization || !authorization.startsWith("Bearer ")) return { ok: false, status: 401 };
  return constantTimeEqual(authorization.slice("Bearer ".length), secret) ? { ok: true } : { ok: false, status: 401 };
}
