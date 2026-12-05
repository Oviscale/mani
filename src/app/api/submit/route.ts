import { submissionSchema } from "@/lib/http/validation";
import { SanitizeError, sanitizeSubmission } from "@/lib/http/sanitize";
import { DbUnavailableError } from "@/lib/db/client";
import { submitEntity } from "@/lib/db/submit-repo";
import { clientIp } from "@/lib/http/rate-limit";
import { createSubmitLimiter, submitRateDecision, SUBMIT_RATE } from "@/lib/http/submit-limit";
import { durableSubmitDecision, neonSubmitStore, cleanupExpired } from "@/lib/http/durable-rate-limit";
import { json, requestIdOf } from "@/lib/http/respond";
import { BODY_LIMITS, BodyTooLargeError, readJsonCapped } from "@/lib/http/body-limit";
import { errorFields, log } from "@/lib/log";
import { after } from "next/server";

export const dynamic = "force-dynamic";

// Per-instance in-memory limiter: a deny-only pre-filter (a local count can never
// exceed the global count, so a local deny is always a safe deny).
const limiter = createSubmitLimiter();
// Global limiter shared across all serverless instances via Neon (migration 006).
const submitStore = neonSubmitStore();

/** Seconds a client should wait before retrying a transient database outage. */
const RETRY_AFTER_SEC = 30;

/**
 * Public write endpoint. Pipeline: rate limit, schema, sanitise (text is data, injection is
 * flagged not executed), then one pending entity plus its ledger row. Never echoes internals.
 */
export async function POST(request: Request) {
  const requestId = requestIdOf(request);

  const ip = clientIp(request.headers);
  const pre = submitRateDecision(limiter, ip);
  if (!pre.ok) return json({ error: "rate_limited", requestId }, 429, requestId, pre.headers);
  const durable = await durableSubmitDecision(submitStore, ip, SUBMIT_RATE);
  if (!durable.allowed) {
    if (durable.degraded) {
      // Store unavailable: fail closed with a short retry rather than allow (a flood
      // must not bypass the cap by inducing row-lock contention).
      log("warn", "submit rate-limit store unavailable; denying as degraded", { requestId });
      return json({ error: "unavailable", requestId }, 503, requestId, { "retry-after": String(durable.retryAfterSec) });
    }
    return json({ error: "rate_limited", requestId }, 429, requestId, { "retry-after": String(durable.retryAfterSec) });
  }
  // Prune expired counters off the response path, on a small fraction of requests.
  if (Math.random() < 0.02) after(() => cleanupExpired());

  let body: unknown;
  try {
    body = await readJsonCapped(request, BODY_LIMITS.submit);
  } catch (e) {
    if (e instanceof BodyTooLargeError) return json({ error: "payload_too_large", requestId }, 413, requestId);
    return json({ error: "bad_request", requestId }, 400, requestId);
  }

  const parsed = submissionSchema.safeParse(body);
  if (!parsed.success) return json({ error: "bad_request", requestId }, 400, requestId);

  let clean: ReturnType<typeof sanitizeSubmission>;
  try {
    clean = sanitizeSubmission(parsed.data);
  } catch (e) {
    if (e instanceof SanitizeError) return json({ error: "bad_request", requestId }, 400, requestId);
    throw e;
  }

  try {
    const { id } = await submitEntity(clean);
    return json({ id, status: "pending", requestId }, 201, requestId);
  } catch (e) {
    log("error", "submission failed", { requestId, ...errorFields(e) });
    if (e instanceof DbUnavailableError) {
      return json({ error: "unavailable", requestId }, 503, requestId, { "retry-after": String(RETRY_AFTER_SEC) });
    }
    return json({ error: "internal", requestId }, 500, requestId);
  }
}
