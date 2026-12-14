import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");

function runHydrate(args: string[]) {
  return spawnSync(process.execPath, ["scripts/hydrate.ts", ...args], {
    cwd: root,
    encoding: "utf8",
    timeout: 30_000,
    env: { ...process.env, DATABASE_URL: "", DATABASE_URL_UNPOOLED: "" },
  });
}

/** Every JSON line the script printed, parsed. */
function lines(stdout: string): Record<string, unknown>[] {
  return stdout
    .split("\n")
    .filter((line) => line.trim().startsWith("{"))
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

// Nothing else in the suite loads scripts/hydrate.ts. It runs under plain
// `node`, which resolves no "@/..." alias and no extensionless import, so an
// import that works in vitest and in the Next build can still stop the script at
// load. This runs the real entry point in its dry-run path: no manifest matches
// the filter, no database is opened and no environment file is read.
describe("scripts/hydrate.ts", () => {
  it("loads and completes a dry run under plain node", () => {
    const run = runHydrate(["--only", "no-such-batch-zz"]);
    expect(run.stderr).not.toContain("ERR_MODULE_NOT_FOUND");
    expect(run.status).toBe(0);
    expect(run.stdout).toContain("DRY RUN complete");
  });
});

// The real entry point against a fixture manifest, dry run only. One entry is
// over the section cap, one carries infobox rows that must be rejected, and one
// is clean: the clean one is the control that the warnings are not unconditional.
describe("scripts/hydrate.ts reports what the validators found", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "mani-hydrate-fixture-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const prose = "A lead paragraph that is comfortably longer than the forty character minimum.";
  const overCap = Array.from({ length: 125 }, (_, i) => `## Heading ${i}\n\nBody ${i}.`).join("\n\n");
  writeFileSync(
    path.join(dir, "wiki-batch-fixture.json"),
    JSON.stringify([
      { slug: "fixture-over-cap", summary: `${prose}\n\n${overCap}` },
      {
        slug: "fixture-bad-facts",
        summary: prose,
        facts: [
          { label: "Founded", value: "AD 79" },
          { label: "Population", value: "552,000", as_of: "2023-02-30" },
          { label: "Website", value: "example", source_url: "javascript:alert(1)" },
        ],
      },
      { slug: "fixture-clean", summary: prose, facts: [{ label: "Founded", value: "AD 79", as_of: "2023-06-30" }] },
    ]),
  );
  const run = runHydrate(["--manifest-dir", dir]);
  const out = lines(run.stdout);
  const planFor = (slug: string) => out.find((l) => l.msg === "plan" && l.slug === slug);

  it("completes the dry run against the fixture directory", () => {
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
    expect(out.filter((l) => l.msg === "plan")).toHaveLength(3);
  });

  it("warns when a body is cut at the section cap, and names the entry", () => {
    expect(planFor("fixture-over-cap")).toMatchObject({ level: "warn", truncated: true, sections: 120 });
    const warning = out.find((l) => typeof l.msg === "string" && l.msg.startsWith("body exceeds the section cap"));
    expect(warning).toMatchObject({ level: "warn", slugs: ["fixture-over-cap"] });
  });

  it("reports each rejected infobox row with its label and its reason", () => {
    const rejected = out.filter((l) => l.msg === "infobox row rejected");
    expect(rejected).toEqual([
      { level: "warn", msg: "infobox row rejected", slug: "fixture-bad-facts", row: 2, label: "Population", reason: "as_of is not a real YYYY-MM-DD date" },
      { level: "warn", msg: "infobox row rejected", slug: "fixture-bad-facts", row: 3, label: "Website", reason: "source_url is not an http(s) link without credentials" },
    ]);
    const plan = planFor("fixture-bad-facts");
    expect(plan?.level).toBe("warn");
    expect(plan?.problems).toEqual([
      'infobox row 2 rejected: "Population" - as_of is not a real YYYY-MM-DD date',
      'infobox row 3 rejected: "Website" - source_url is not an http(s) link without credentials',
    ]);
  });

  it("CONTROL the clean entry draws no warning", () => {
    expect(planFor("fixture-clean")).toMatchObject({ level: "info", truncated: false, problems: [], factRejections: [] });
  });

  it("refuses --manifest-dir together with --apply, so a fixture can never be written", () => {
    const refused = runHydrate(["--manifest-dir", dir, "--apply"]);
    expect(refused.status).toBe(1);
    expect(refused.stdout).toContain("dry-run only");
    expect(refused.stdout).not.toContain("hydration applied");
  });
});
