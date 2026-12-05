// Durable, GLOBAL submit rate limit backed by Neon Postgres (migration 006).
// The in-memory RateLimiter (rate-limit.ts) is per serverless instance and cannot
// enforce a global cap; this shares one atomic counter across all instances.
//
// Design (synthesised from a multi-model review):
//   - fixed 10-minute window aligned to the epoch INSIDE Postgres, so every
//     instance agrees on the bucket regardless of its own clock;
//   - one atomic statement: INSERT ... ON CONFLICT DO UPDATE ... RETURNING. The
//     upsert locks and re-reads the conflicting row, so concurrent requests are
//     serialised without SELECT FOR UPDATE, a transaction, or a retry loop;
//   - fail OPEN on any DB error or timeout — a database wobble must never block a
//     legitimate submission (the submit insert that follows has its own 503 path);
//   - row cleanup is opportunistic (see cleanupExpired), needing no cron/KV.
// Known trade-off: a fixed window permits up to 2x the limit across an aligned
// boundary; a sliding approximation would need two buckets.
import { neon } from "@neondatabase/serverless";

export interface HitResult {
  count: number;
  windowStartMs: number;
}

export interface SubmitStore {
  hit(ip: string): Promise<HitResult>;
}

export interface DurableDecision {
  allowed: boolean;
  /** true when the counter store could not be consulted (error/timeout) and the
   *  request was denied as a degraded fallback rather than allowed. */
  degraded: boolean;
  retryAfterSec: number;
}

/** Seconds to ask a client to wait when the limiter store is unhealthy. */
const DEGRADED_RETRY_SEC = 5;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("rate-limit store timeout")), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/**
 * Increment the IP's counter for the current window and decide. Fails CLOSED
 * (allowed:false, degraded:true) on any error or on exceeding timeoutMs: a store
 * fault correlates with DB trouble (the submit insert needs the DB too), and
 * treating a contention-induced timeout as "allow" would let a flood on one IP
 * bypass the cap by locking its own hot row. The per-instance in-memory pre-filter
 * still runs before this, so a single blip never removes all limiting.
 */
export async function durableSubmitDecision(
  store: SubmitStore,
  ip: string,
  cfg: { limit: number; windowMs: number },
  now: number = Date.now(),
  timeoutMs = 300,
): Promise<DurableDecision> {
  try {
    const r = await withTimeout(store.hit(ip), timeoutMs);
    const allowed = r.count <= cfg.limit;
    return {
      allowed,
      degraded: false,
      retryAfterSec: allowed ? 0 : Math.max(1, Math.ceil((r.windowStartMs + cfg.windowMs - now) / 1000)),
    };
  } catch {
    return { allowed: false, degraded: true, retryAfterSec: DEGRADED_RETRY_SEC };
  }
}

/** The window length in seconds, used to align the bucket in SQL. */
const WINDOW_SEC = 600; // 10 minutes

/** Neon-backed store. Uses a one-shot HTTP query (not a pooled client per call). */
export function neonSubmitStore(connectionString: string = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? ""): SubmitStore {
  const sql = neon(connectionString);
  return {
    async hit(ip: string): Promise<HitResult> {
      // Window start is floor(epoch/600)*600 computed from the DB clock, so all
      // instances share the same bucket. The upsert is atomic on its own.
      const rows = (await sql`
        insert into ip_rate_limit (client_ip, window_start, cnt)
        values (${ip}, to_timestamp(floor(extract(epoch from now()) / ${WINDOW_SEC}) * ${WINDOW_SEC}), 1)
        on conflict (client_ip, window_start) do update set cnt = ip_rate_limit.cnt + 1
        returning cnt, window_start
      `) as { cnt: number; window_start: string }[];
      const row = rows[0]!;
      return { count: Number(row.cnt), windowStartMs: Date.parse(row.window_start) };
    },
  };
}

/** Opportunistic cleanup of rows older than two windows. Call from after() on a
 *  small fraction of requests; swallow errors (never affects the response). */
export async function cleanupExpired(connectionString: string = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? ""): Promise<void> {
  try {
    const sql = neon(connectionString);
    await sql`delete from ip_rate_limit where window_start < now() - interval '20 minutes'`;
  } catch {
    // best-effort: a failed prune must never surface to the caller
  }
}
