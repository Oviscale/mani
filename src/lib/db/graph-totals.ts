import { cache } from "react";
import { query } from "@/lib/db/client";

export type GraphTotals = { nodes: number; edges: number };

/**
 * Published node and edge counts, memoised for the lifetime of one request.
 *
 * Both the landing hero and the site footer need these numbers, and the footer
 * now renders from the root layout on every route. Without `cache()` that is two
 * identical round trips per request on every page, and on a route whose own data
 * never touched the counts it would be a second query added for a footer line.
 * `cache()` is per-request, not cross-request, so the figures are never stale.
 *
 * It resolves to zeros rather than throwing when the database is unreachable: a
 * missing count must not take a whole page down. The caller cannot distinguish
 * "no entries" from "could not read", which is why the footer prints the counts
 * only when they are non-zero.
 */
export const fetchGraphTotals = cache(async (): Promise<GraphTotals> => {
  try {
    const totals = await query<GraphTotals>(
      `select (select count(*) from entities where superseded_at is null and status = 'published')::int as nodes,
              (select count(*) from edges e
                 join entities a on a.id = e.src and a.superseded_at is null and a.status = 'published'
                 join entities b on b.id = e.dst and b.superseded_at is null and b.status = 'published'
               where e.superseded_at is null)::int as edges`,
    );
    return { nodes: totals[0]?.nodes ?? 0, edges: totals[0]?.edges ?? 0 };
  } catch {
    return { nodes: 0, edges: 0 };
  }
});
