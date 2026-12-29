import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The decision_ledger action vocabulary, as a CHECK constraint, must accept every
 * action the code can actually write.
 *
 * migrations/001_init.sql documents the vocabulary in a comment:
 * "submitted|published|corrected|removed|appealed". That comment is WRONG, and
 * nothing enforced it, so the error sat there unnoticed.
 * src/lib/db/moderation-repo.ts types the action as
 * "published" | "rejected" | "removed" | "appealed" and returns
 * ledgerAction: "rejected" when a moderator rejects a submission.
 *
 * A constraint built from the comment validates fine against the 967 rows that
 * exist, passes every test in this suite, and then fails the first rejection a
 * moderator makes. That is the shape of failure this file exists to prevent: the
 * list is derived from the code, not retyped beside it.
 */
const migration = readFileSync("migrations/008_correction_close_and_link.sql", "utf8");
const moderation = readFileSync("src/lib/db/moderation-repo.ts", "utf8");

/** The actions the constraint accepts, read out of the migration. */
function constraintVocabulary(): string[] {
  const check = /decision_ledger_action_chk\s+check \(action in \(([^)]+)\)\)/.exec(migration)?.[1];
  if (!check) throw new Error("no decision_ledger_action_chk found in migration 008");
  return [...check.matchAll(/'([^']+)'/g)].map((m) => m[1] ?? "");
}

/** The actions the moderation path can write, read out of its TypeScript union. */
function moderationVocabulary(): string[] {
  const union = /ledgerAction:\s*((?:"[a-z]+"\s*\|?\s*)+);/.exec(moderation)?.[1];
  if (!union) throw new Error("no ledgerAction union found in moderation-repo.ts");
  return [...union.matchAll(/"([a-z]+)"/g)].map((m) => m[1] ?? "");
}

describe("the ledger action vocabulary covers every action the code writes", () => {
  it("reads a non-empty vocabulary out of the migration", () => {
    expect(constraintVocabulary().length).toBeGreaterThanOrEqual(6);
  });

  it("reads the moderation union, including rejected", () => {
    const union = moderationVocabulary();
    expect(union).toContain("rejected");
    expect(union.length).toBeGreaterThanOrEqual(4);
  });

  it("the constraint accepts every action the moderation path can write", () => {
    const allowed = constraintVocabulary();
    for (const action of moderationVocabulary()) {
      expect(allowed, `moderation writes "${action}" and the CHECK would refuse it`).toContain(action);
    }
  });

  it("the constraint accepts every action written as a literal anywhere in the write paths", () => {
    const allowed = constraintVocabulary();
    // The literal in each insert, read from source rather than listed here.
    const sources = [
      "src/lib/content/hydrate-apply.ts",
      "src/lib/db/submit-repo.ts",
      "scripts/hydrate-image.ts",
      "scripts/hydrate-text.mjs",
    ];
    const written = new Set<string>();
    for (const file of sources) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/LEDGER_ACTION\s*=\s*"([a-z]+)"/g)) written.add(m[1] ?? "");
      for (const m of text.matchAll(/action,\s*reason,\s*actor\)\s*values\s*\(\$1,\s*'([a-z]+)'/g)) written.add(m[1] ?? "");
    }
    expect(written.size, "no literal ledger action was found in any write path").toBeGreaterThan(0);
    for (const action of written) {
      expect(allowed, `a write path writes "${action}" and the CHECK would refuse it`).toContain(action);
    }
  });

  it("CONTROL the vocabulary 001_init.sql documents is NOT the one in force", () => {
    // The comment omits 'rejected'. If this ever matches the constraint again,
    // either the comment was corrected or the constraint lost an action the code
    // still writes - and the row above says which.
    const documented = ["submitted", "published", "corrected", "removed", "appealed"];
    expect(constraintVocabulary()).not.toEqual(documented);
    expect(documented).not.toContain("rejected");
  });

  it("CONTROL the readers fail loudly rather than returning an empty list", () => {
    // An empty vocabulary would make every row above vacuously true.
    expect(constraintVocabulary()).not.toHaveLength(0);
    expect(moderationVocabulary()).not.toHaveLength(0);
  });
});
