// A body over 20,000 characters passed every prose gate and was then refused by
// the database. Migration 005 puts a CHECK on entities.summary at 20,000 and
// scripts/hydrate-text.mjs mirrors it, so the refusal arrives at the very last
// step - after the citation work, after the prune, and after a judge call that
// takes about ninety seconds and cannot be reused.
//
// Measured on 1 January 2027: george-padmore at 20,308 characters cleared every
// lexical check, was judged by gemini with 0 refusals of 150 sentences, was
// written into wiki-batch-32.json, and was then skipped by hydrate-text with
// "summary too long". One body of the 85 clean ones - but the cost of finding
// out last is a judge call, and the writer will produce more.
//
// The number is written here as a LITERAL. A test that reads the constant it
// pins cannot fail when that constant changes.
import { describe, expect, it } from "vitest";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import path from "node:path";

const load = async <T>(file: string): Promise<T> =>
  (await import(pathToFileURL(path.join(process.cwd(), "scripts", "hydrate", file)).href)) as T;

type Validate = {
  BODY_MAX: number;
  check: (entry: { slug: string; body: string; references?: unknown[] }) => {
    bodyTooLong: boolean;
    bodyChars: number;
  };
};

const entry = (chars: number) => ({
  slug: "fixture",
  // One cited sentence repeated to length, so nothing else in the report fires
  // for a reason this test is not about.
  body: "x".repeat(chars),
  references: [{ title: "t", url: "https://example.org/a" }],
});

describe("the 20,000 character database cap", () => {
  it("is the same number the migration and the apply step use", async () => {
    const { BODY_MAX } = await load<Validate>("validate-prose.mjs");
    expect(BODY_MAX).toBe(20000);
    const applied = readFileSync(path.join(process.cwd(), "scripts", "hydrate-text.mjs"), "utf8");
    expect(applied).toContain("const SUMMARY_MAX = 20000;");
  });

  it("reports a body one character over as too long", async () => {
    const { check } = await load<Validate>("validate-prose.mjs");
    const r = check(entry(20001));
    expect(r.bodyChars).toBe(20001);
    expect(r.bodyTooLong).toBe(true);
  });

  // BOUNDARY, the other side: exactly at the cap must pass, or the check is
  // off by one against a constraint that reads `<= 20000`.
  it("lets a body of exactly 20,000 through", async () => {
    const { check } = await load<Validate>("validate-prose.mjs");
    const r = check(entry(20000));
    expect(r.bodyChars).toBe(20000);
    expect(r.bodyTooLong).toBe(false);
  });

  it("reports an ordinary body as not too long", async () => {
    const { check } = await load<Validate>("validate-prose.mjs");
    expect(check(entry(1200)).bodyTooLong).toBe(false);
  });

  // The clean predicate is what downstream reads to decide what may be judged
  // and published, so the new field has to be IN it, not merely reported.
  it("the clean predicate counts it", () => {
    const src = readFileSync(
      path.join(process.cwd(), "scripts", "hydrate", "validate-prose.mjs"),
      "utf8",
    );
    const stripped = src.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
    expect(stripped).toMatch(/r\.markersOutOfRange === 0\s*&&\s*r\.bodyTooLong === false/);
  });
});
