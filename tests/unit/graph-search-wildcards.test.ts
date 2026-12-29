import { beforeEach, describe, expect, it, vi } from "vitest";

// /api/graph takes the same free-text term as /search and pasted it straight
// into an ILIKE pattern with no escaping. Measured against production at
// 78151d7: /api/graph?q=%25 returned all 270 published nodes, where
// /api/graph?q=Manchester returned 54 and a nonsense term returned 0. The
// /search path was fixed in 722c9f6; this one was missed, and it is the public,
// unauthenticated, unrate-limited API that can return up to 5,000 rows.
const query = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/client.ts", () => ({ query }));

import { fetchGraph } from "@/lib/db/graph-repo";

async function call(term: string): Promise<{ sql: string; params: unknown[] }> {
  query.mockResolvedValueOnce([]);
  await fetchGraph(10, term);
  return { sql: query.mock.calls[0]![0] as string, params: query.mock.calls[0]![1] as unknown[] };
}

describe("the graph API escapes a term's wildcards", () => {
  beforeEach(() => {
    query.mockReset();
  });

  it("escapes a per-cent sign instead of letting it match everything", async () => {
    const { params } = await call("100%");
    expect(params).toContain("%100\\%%");
  });

  it("escapes an underscore", async () => {
    expect((await call("a_b")).params).toContain("%a\\_b%");
  });

  it("escapes a backslash first", async () => {
    expect((await call("\\%")).params).toContain("%\\\\\\%%");
  });

  it("declares the escape character on every ILIKE in the statement", async () => {
    const { sql } = await call("manchester");
    const ilikes = sql.match(/ilike/gi) ?? [];
    expect(ilikes.length).toBeGreaterThan(0);
    expect(sql.match(/escape\s+'\\'/gi) ?? []).toHaveLength(ilikes.length);
  });

  it("builds the pattern in the parameter, not by concatenating in SQL", async () => {
    // "'%' || $2 || '%'" is how the wildcards got in: the term was glued to
    // them inside the statement, where no escaping could reach it.
    const { sql } = await call("manchester");
    expect(sql).not.toContain("||");
  });

  it("CONTROL an ordinary term is unchanged apart from its own wildcards", async () => {
    expect((await call("Manchester")).params).toContain("%Manchester%");
  });
});
