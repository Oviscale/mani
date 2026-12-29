import { beforeEach, describe, expect, it, vi } from "vitest";

// A search term is pasted straight into an ILIKE pattern, so the user's own text
// decides what the pattern MEANS. Searching for "100%" matched every published
// entity, because % is ILIKE's "any run of characters"; "_" matched any single
// character. Both are ordinary things to type. The term has to be escaped and
// the escape character declared, or the search silently answers a different
// question from the one asked.
const query = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/client.ts", () => ({ query }));

import { searchPublishedEntities } from "@/lib/db/content-repo";

async function patternFor(term: string): Promise<string> {
  query.mockResolvedValueOnce([]);
  await searchPublishedEntities(term, 5);
  return query.mock.calls[0]![1]![0] as string;
}

async function sqlFor(term: string): Promise<string> {
  query.mockResolvedValueOnce([]);
  await searchPublishedEntities(term, 5);
  return query.mock.calls[0]![0] as string;
}

describe("a search term cannot smuggle ILIKE wildcards into the pattern", () => {
  beforeEach(() => {
    query.mockReset();
  });

  it("escapes a per-cent sign, so q=100% is a literal search and not a match-all", async () => {
    expect(await patternFor("100%")).toBe("%100\\%%");
  });

  it("escapes an underscore, so q=a_b does not match any three characters", async () => {
    expect(await patternFor("a_b")).toBe("%a\\_b%");
  });

  it("escapes a backslash first, so the escape character itself cannot be injected", async () => {
    // "\%" must become "\\\%": the backslash is literal and the % is escaped.
    // Escaping % before \ would produce "\\%" — a literal backslash followed by
    // a live wildcard, which is the bug in disguise.
    expect(await patternFor("\\%")).toBe("%\\\\\\%%");
  });

  it("declares the escape character on every ILIKE in the statement", async () => {
    const sql = await sqlFor("manchester");
    const ilikes = sql.match(/ilike/gi) ?? [];
    const escapes = sql.match(/escape\s+'\\'/gi) ?? [];
    expect(ilikes.length).toBeGreaterThan(0);
    expect(escapes).toHaveLength(ilikes.length);
  });

  it("binds the pattern as $1 and the limit as $2", async () => {
    // Every ILIKE read $1 and the limit $2. Changing a marker to $0 is invalid
    // Postgres and would 500 the search, and all three rows above still passed:
    // they read the pattern and the escape clauses, never the markers. The
    // driver is mocked here, so only an assertion can catch it.
    const sql = await sqlFor("manchester");
    expect(sql.match(/\$1/g) ?? []).toHaveLength(3);
    expect(sql.match(/\$2/g) ?? []).toHaveLength(1);
    expect(sql).not.toMatch(/\$0/);
  });

  it("CONTROL leaves an ordinary term alone, so escaping has not broken search", async () => {
    expect(await patternFor("Manchester")).toBe("%Manchester%");
  });

  it("CONTROL still wraps the term in the two wildcards the search needs", async () => {
    // The two framing wildcards are OURS and must stay live; every wildcard
    // inside them came from the user and must not be. Checked by removing each
    // escaped pair, so what is left is only the live wildcards.
    const pattern = await patternFor("a%b_c");
    expect(pattern.startsWith("%")).toBe(true);
    expect(pattern.endsWith("%")).toBe(true);
    const inner = pattern.slice(1, -1).replace(/\\./g, "");
    expect(inner).not.toContain("%");
    expect(inner).not.toContain("_");
  });
});
