// The PostToolUse hook decides what to run after an edit. If its path filter is
// wrong it either fires on everything (13 seconds an edit) or on nothing (a
// gate that cannot fail). Both failures are silent, so both are pinned here.
import { describe, expect, it } from "vitest";
import path from "node:path";
import { isSourceEdit, testsFor } from "../../.claude/hooks/after-src-edit.mjs";

const abs = (p: string) => path.join(process.cwd(), p);

describe("isSourceEdit", () => {
  it("fires on a TypeScript module under src/", () => {
    expect(isSourceEdit(abs("src/lib/db/client.ts"))).toBe(true);
    expect(isSourceEdit(abs("src/app/page.tsx"))).toBe(true);
  });

  it("does not fire on tests, on non-TypeScript files, or outside src/", () => {
    expect(isSourceEdit(abs("tests/unit/body-limit.test.ts"))).toBe(false);
    expect(isSourceEdit(abs("src/app/globals.css"))).toBe(false);
    expect(isSourceEdit(abs("scripts/hydrate.ts"))).toBe(false);
    expect(isSourceEdit(abs("CLAUDE.md"))).toBe(false);
  });

  it("does not fire on a path outside the repository, or on no path at all", () => {
    expect(isSourceEdit("C:/Windows/System32/src/evil.ts")).toBe(false);
    expect(isSourceEdit(undefined)).toBe(false);
    expect(isSourceEdit("")).toBe(false);
  });
});

describe("testsFor", () => {
  const files = ["tests/unit/a.test.ts", "tests/unit/b.test.ts", "tests/unit/c.test.ts"];
  const bodies: Record<string, string> = {
    "tests/unit/a.test.ts": 'import { query } from "@/lib/db/client";',
    "tests/unit/b.test.ts": 'describe("client", () => {});',
    "tests/unit/c.test.ts": 'import { unrelated } from "@/lib/other/thing";',
  };
  const read = (t: string) => bodies[t] ?? "";

  it("finds a test that imports the module by its alias", () => {
    expect(testsFor(abs("src/lib/db/client.ts"), files, read)).toContain("tests/unit/a.test.ts");
  });

  it("finds a test that names the module without importing it", () => {
    expect(testsFor(abs("src/lib/db/client.ts"), files, read)).toContain("tests/unit/b.test.ts");
  });

  it("CONTROL - does not return a test that mentions neither", () => {
    // Without this the filter could return every file and still pass above.
    expect(testsFor(abs("src/lib/db/client.ts"), files, read)).not.toContain("tests/unit/c.test.ts");
  });

  it("CONTROL - returns nothing for a module no test mentions", () => {
    // An unguarded module must be reported as unguarded, not quietly passed.
    expect(testsFor(abs("src/lib/nothing/mentions-this.ts"), files, read)).toEqual([]);
  });
});

describe("the hook as a process", () => {
  // The tests above only exercise the pure functions. A mutation that made
  // main() ignore isSourceEdit entirely survived all of them, because nothing
  // ran the hook itself. This does, with a payload it must decline.
  it("does nothing at all for an edit outside src/", async () => {
    const { execFileSync } = await import("node:child_process");
    const payload = JSON.stringify({
      tool_name: "Edit",
      tool_input: { file_path: path.join(process.cwd(), "README.md") },
    });
    let stderr = "";
    let code = 0;
    try {
      execFileSync("node", [".claude/hooks/after-src-edit.mjs"], {
        cwd: process.cwd(), input: payload, encoding: "utf8", stdio: "pipe",
      });
    } catch (e) {
      const err = e as { status?: number; stderr?: string };
      code = err.status ?? 1;
      stderr = err.stderr ?? "";
    }
    expect(code).toBe(0);
    expect(stderr).toBe("");
  });
});
