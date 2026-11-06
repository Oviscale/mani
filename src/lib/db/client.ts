import { neon, Pool, type NeonQueryFunction } from "@neondatabase/serverless";

export class DbUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DbUnavailableError";
  }
}

let pooled: NeonQueryFunction<false, false> | undefined;

/** Runtime reads: pooled URL through Neon's HTTP driver (no session state needed). */
function sql(): NeonQueryFunction<false, false> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new DbUnavailableError("DATABASE_URL is not set");
  pooled ??= neon(url);
  return pooled;
}

export function withTimeout<T>(p: Promise<T>, ms: number, what = "query"): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DbUnavailableError(`${what} timed out after ${ms} ms`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

export type Row = Record<string, unknown>;

export async function query<T extends Row = Row>(text: string, params: unknown[] = [], timeoutMs = 8_000): Promise<T[]> {
  try {
    return (await withTimeout(sql().query(text, params), timeoutMs)) as T[];
  } catch (e) {
    if (e instanceof DbUnavailableError) throw e;
    throw new DbUnavailableError(e instanceof Error ? e.message : String(e));
  }
}

/** Jobs that need session state (the advisory lock) use the direct URL: the pooler runs in transaction mode. */
export function directPool(): Pool {
  const url = process.env.DATABASE_URL_UNPOOLED;
  if (!url) throw new DbUnavailableError("DATABASE_URL_UNPOOLED is not set");
  return new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 10_000 });
}
