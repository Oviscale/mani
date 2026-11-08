import { submissionSchema } from "@/lib/http/validation";
import { SanitizeError, sanitizeSubmission } from "@/lib/http/sanitize";
import { DbUnavailableError } from "@/lib/db/client";
import { submitEntity } from "@/lib/db/submit-repo";
import { clientIp } from "@/lib/http/rate-limit";
import { createSubmitLimiter, submitRateDecision } from "@/lib/http/submit-limit";
import { json, requestIdOf } from "@/lib/http/respond";
import { errorFields, log } from "@/lib/log";

export const dynamic = "force-dynamic";

// Per instance, in memory: best-effort only (see rate-limit.ts).
const limiter = createSubmitLimiter();

/** Seconds a client should wait before retrying a transient database outage. */
const RETRY_AFTER_SEC = 30;

/**
 * Public write endpoint. Pipeline: rate limit, schema, sanitise (text is data, injection is
 * flagged not executed), then one pending entity plus its ledger row. Never echoes internals.
 */
export async function POST(request: Request) {
  const requestId = requestIdOf(request);

  const rate = submitRateDecision(limiter, clientIp(request.headers));
  if (!rate.ok) return json({ error: "rate_limited", requestId }, 429, requestId, rate.headers);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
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
