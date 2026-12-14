import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Nothing else in the suite loads scripts/hydrate.ts. It runs under plain
// `node`, which resolves no "@/..." alias and no extensionless import, so an
// import that works in vitest and in the Next build can still stop the script at
// load. This runs the real entry point in its dry-run path: no manifest matches
// the filter, no database is opened and no environment file is read.
describe("scripts/hydrate.ts", () => {
  it("loads and completes a dry run under plain node", () => {
    const root = path.resolve(import.meta.dirname, "../..");
    const run = spawnSync(process.execPath, ["scripts/hydrate.ts", "--only", "no-such-batch-zz"], {
      cwd: root,
      encoding: "utf8",
      timeout: 30_000,
      env: { ...process.env, DATABASE_URL: "", DATABASE_URL_UNPOOLED: "" },
    });
    expect(run.stderr).not.toContain("ERR_MODULE_NOT_FOUND");
    expect(run.status).toBe(0);
    expect(run.stdout).toContain("DRY RUN complete");
  });
});
