// No script may build a filesystem path out of a URL pathname.
//
// `new URL(".", import.meta.url).pathname` keeps the path percent-encoded, so
// this repository's own directory - `Apps 2` - arrives as `Apps%202` and every
// read from it fails. Four control scripts broke the moment the pipeline moved
// out of a scratch folder whose path happened to have no spaces in it, and
// build-manifests.mjs would have reported "no control marker" and refused to
// build anything, which reads as a missing control rather than a broken path.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const HYDRATE = path.join(process.cwd(), "scripts", "hydrate");
const scripts = readdirSync(HYDRATE).filter((f) => f.endsWith(".mjs")).sort();

// Any `.pathname` taken off a URL and used as a path. fileURLToPath is the
// decoded equivalent and is what these scripts must use.
const ENCODED_PATH = /new URL\([^)]*\)\s*\.pathname/;

describe("path resolution in the hydration scripts", () => {
  it("finds scripts to check, so an empty sweep cannot pass", () => {
    // Without this a renamed folder would give [] and every assertion below
    // would hold vacuously.
    expect(scripts.length).toBeGreaterThanOrEqual(30);
  });

  it.each(scripts)("%s does not build a path from a URL pathname", (script) => {
    // Comments are stripped first. The four scripts that were fixed carry a note
    // explaining the bug, and that note quotes the pattern - so the first run of
    // this test reported them as still broken. A detector that matches its own
    // documentation is a false alarm waiting to be silenced the wrong way.
    const src = readFileSync(path.join(HYDRATE, script), "utf8")
      .split("\n")
      .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*"))
      .join("\n");
    expect(src).not.toMatch(ENCODED_PATH);
  });

  it("CONTROL - the detector recognises the pattern it is looking for", () => {
    // A positive control: if ENCODED_PATH stopped matching, every row above
    // would pass whatever the scripts contained.
    expect('const here = new URL(".", import.meta.url).pathname.replace(/x/, "y");')
      .toMatch(ENCODED_PATH);
    expect('const here = fileURLToPath(new URL(".", import.meta.url));')
      .not.toMatch(ENCODED_PATH);
  });
});
