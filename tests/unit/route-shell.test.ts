import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

const home = readFileSync("src/app/page.tsx", "utf8");
const layout = readFileSync("src/app/layout.tsx", "utf8");
const hero = readFileSync("src/app/_components/LandingHero.tsx", "utf8");

describe("the application shell", () => {
  it("renders the header and footer from the root layout", () => {
    expect(layout).toContain("<SiteHeader />");
    expect(layout).toContain("<SiteFooter />");
  });

  it("no longer defines a header inside the homepage", () => {
    // The header was inline here, so it existed on one route only.
    expect(home).not.toContain('<header className="oa-brand"');
    expect(home).not.toContain('<footer className="oa-foot"');
  });

  it("gives the skip link a target that exists in the layout", () => {
    const target = layout.match(/href="#([\w-]+)">Skip to content/)?.[1];
    expect(target).toBeDefined();
    expect(layout).toContain(`id="${target}"`);
  });
});

describe("the homepage ships no graph", () => {
  it("does not import the graph component or the graph repository", () => {
    // /  called fetchGraph(5000) and rendered sigma for every first-time
    // visitor, purely so the hero could read two array lengths.
    const imports = home.split("\n").filter((line) => line.startsWith("import "));
    expect(imports.join("\n")).not.toContain("NodeAscentGraph");
    expect(imports.join("\n")).not.toContain("graph-repo");
    // Nothing may call it either, comments aside.
    expect(home).not.toMatch(/(?<!\/\/ [^\n]*)\bawait fetchGraph\(/);
  });

  it("CONTROL the import check can fail", () => {
    const fake = 'import NodeAscentGraph from "./_components/NodeAscentGraph";';
    const imports = fake.split("\n").filter((line) => line.startsWith("import "));
    expect(imports.join("\n")).toContain("NodeAscentGraph");
  });

  it("counts entries with a query instead of fetching every row", () => {
    // The counts moved out of page.tsx into a request-memoised helper, because
    // the footer in the root layout needs the same two figures on every route
    // and a prop would have to be threaded through every page. The behaviour
    // being pinned is "count in SQL", not "count in this file", so the
    // assertion follows the query rather than the location.
    const totals = readFileSync("src/lib/db/graph-totals.ts", "utf8");
    expect(totals).toContain("select count(*) from entities");
    expect(home).toContain("fetchGraphTotals");
    // It must still not pull whole rows back to measure their length.
    expect(totals).not.toContain("select *");
  });

  it("memoises the counts so the footer does not double the query", () => {
    // Without cache() the layout's footer and the hero each run the same count
    // on every request: one extra round trip on every page in the archive.
    const totals = readFileSync("src/lib/db/graph-totals.ts", "utf8");
    expect(totals).toContain('from "react"');
    expect(totals).toContain("cache(");
    const footer = readFileSync("src/app/_components/SiteFooter.tsx", "utf8");
    expect(footer).toContain("fetchGraphTotals");
  });

  it("gives every route exactly one main landmark", () => {
    // The homepage rendered no <main> at all once the graph left it, and
    // /explore rendered a second one of its own. Both broke "skip to content".
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).toContain('<main id="main-content">');
    for (const route of [
      "src/app/page.tsx",
      "src/app/explore/page.tsx",
      "src/app/contribute/page.tsx",
      "src/app/search/page.tsx",
      "src/app/login/page.tsx",
      "src/app/profile/page.tsx",
      "src/app/not-found.tsx",
      "src/app/node/[slug]/page.tsx",
      "src/app/category/[slug]/page.tsx",
    ]) {
      expect(readFileSync(route, "utf8"), route).not.toContain("<main");
    }
  });

  it("does not wrap the whole of main in a second landmark", () => {
    // The node and 404 pages were <main aria-labelledby="…">. Converting them to
    // a labelled <section> kept the string but produced a named region wrapping
    // all of main: a second landmark over the same content, which is noise in a
    // landmark list rather than a route to anything. Chrome reported an unnamed
    // main containing a named region. The h1 inside already names the page.
    // Only the OUTER wrapper. The node page's own subsections - Summary,
    // Connections, Gallery, Evidence, References - are labelled regions on
    // purpose and are each a real destination; a first version of this test
    // failed on those, which was the test being wrong, not the page.
    for (const [route, labelId] of [["src/app/node/[slug]/page.tsx", "nd-title"], ["src/app/not-found.tsx", "nf-title"]] as const) {
      const source = readFileSync(route, "utf8");
      expect(source, route).not.toContain(`aria-labelledby="${labelId}"`);
      expect(source, route).not.toMatch(/<main/);
      // The h1 that used to supply the landmark name is still there and still
      // carries the id, so the page is named for anyone reading the outline.
      expect(source, route).toContain(`id="${labelId}"`);
    }
  });

  it("gives the site-wide JSON-LD block the request nonce", () => {
    // Consistency with the other script elements, not a CSP requirement. An
    // earlier version of this test claimed the un-nonced block was "refused on
    // every route". That was false: measured in real Chrome against a fixture
    // serving script-src 'self' 'nonce-…' 'strict-dynamic', an un-nonced
    // application/ld+json block stays in the DOM, parses, and logs nothing,
    // while an un-nonced inline <script> beside it is refused. A data block is
    // never executed, so script-src never applies. Kept because it costs
    // nothing and a future change of type would then be covered.
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).toMatch(/type="application\/ld\+json" nonce=\{nonce\}/);
  });

  it("keeps exactly one h1 on the explore route whichever view is showing", () => {
    // The list view carried its own h1 from when the graph was the homepage,
    // so /explore rendered two in list view and one in graph view: the h1 count
    // changed with a button press. A live check of the deployed preview
    // measured 2 on /explore and 1 everywhere else.
    const explore = readFileSync("src/app/explore/page.tsx", "utf8");
    const graph = readFileSync("src/app/_components/NodeAscentGraph.tsx", "utf8");
    expect((explore.match(/<h1/g) ?? []).length).toBe(1);
    expect(graph).not.toContain("<h1");
  });

  it("sends the primary call to action to the graph route", () => {
    // It pointed at #graph-main, which was the <main> containing #landing, so
    // the button scrolled to roughly where the reader already was.
    expect(hero).toContain('href="/explore"');
    expect(hero).not.toContain('href="#graph-main"');
  });
});

describe("the routes that returned 404 in production", () => {
  it.each(["explore", "contribute"])("/%s has a page", (segment) => {
    expect(existsSync(`src/app/${segment}/page.tsx`)).toBe(true);
  });

  it("serves the graph from /explore", () => {
    expect(readFileSync("src/app/explore/page.tsx", "utf8")).toContain("NodeAscentGraph");
  });

  it("server-renders the contribute guidance so it reads without JavaScript", () => {
    const contribute = readFileSync("src/app/contribute/page.tsx", "utf8");
    expect(contribute).not.toContain('"use client"');
    expect(contribute).toContain("What counts as a source");
  });

  it("CONTROL the contribute page states the mirror rule, not an independence rule", () => {
    const contribute = readFileSync("src/app/contribute/page.tsx", "utf8");
    expect(contribute).toContain("republishes");
    expect(contribute.toLowerCase()).not.toContain("independent source");
  });
});

describe("the visual QA sweep runs in CI, or says it did not", () => {
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");
  const job = /\n  visual-qa:\n[\s\S]*?(?=\n  [a-z-]+:\n)/.exec(ci);

  it("declares the job at all", () => {
    expect(job, "no visual-qa job found in .github/workflows/ci.yml").not.toBeNull();
  });

  it("resolves its target from the dispatch input or the repository variable", () => {
    // The repository variable was unset for the whole of the sweep's first
    // life, so every push to main reported this job as a failure. Pinning both
    // sources keeps a future edit from dropping one of them and leaving the
    // job dispatch-only again.
    expect(job![0]).toContain("inputs.visual_qa_base_url");
    expect(job![0]).toContain("vars.VISUAL_QA_BASE_URL");
    expect(ci).toContain("visual_qa_base_url:");
  });

  it("FAILS rather than skips when no target resolves", () => {
    // A skip is the dangerous outcome: a green tick for a sweep that measured
    // nothing. The guard must raise an error annotation and exit non-zero.
    expect(job![0]).toMatch(/::error::/);
    expect(job![0]).toMatch(/exit 1/);
    expect(job![0]).not.toMatch(/continue-on-error:\s*true/);
  });

  it("runs on a push to main, not only on dispatch", () => {
    expect(job![0]).toContain("github.event_name == 'push'");
  });

  it("keeps the evidence when it fails", () => {
    expect(job![0]).toContain("upload-artifact");
    expect(job![0]).toContain("playwright-report/");
  });

  it("waits for the deployment of the commit under test before sweeping", () => {
    // Run 52581809204 on cc02c3f failed reporting exactly the defect that
    // commit fixed. An adversarial review corrected my account of HOW: the
    // alias moved to cc02c3f at 18:07:06.347, and the failing case ran
    // 18:06:59.8 to 18:07:18.4, straddling the cutover. Cases 1-12 measured
    // the previous build, 14-41 the new one, and the sweep reported the old
    // build's defect under the new commit's name. A sweep that cannot say
    // which build it measured is not a gate, so the job polls /api/health
    // until the deployed commit matches the commit under test.
    expect(job![0]).toContain("/api/health");
    expect(job![0]).toContain("github.sha");
  });

  it("FAILS rather than sweeping anyway when that deployment never arrives", () => {
    // Sweeping the wrong build is the failure mode being closed. Timing out
    // and sweeping regardless would reinstate it under a green tick.
    const wait = /- name: Wait for[\s\S]*?(?=\n      - name:)/.exec(job![0]);
    expect(wait, "no wait-for-deployment step in the visual-qa job").not.toBeNull();
    expect(wait![0]).toMatch(/::error::/);
    expect(wait![0]).toMatch(/exit 1/);
  });

  it("CONTROL passes only on an exact match with that commit", () => {
    // A build with no VERCEL_GIT_COMMIT_SHA reports "unknown", and an
    // unreachable site reports nothing at all. A loose comparison, or an
    // early exit outside the comparison, would let the poll pass on the first
    // response from any build at all. The step must succeed only where the
    // read value equals the commit under test exactly.
    const wait = /- name: Wait for[\s\S]*?(?=\n      - name:)/.exec(job![0]);
    expect(wait![0]).toMatch(/\[ "\$seen" = "\$WANT" \]/);
    expect((wait![0].match(/exit 0/g) ?? []).length).toBe(1);
    expect(wait![0]).not.toMatch(/grep -q|\bcase \$seen\b|\*"\$WANT"\*/);
  });

  it("cannot be switched off, pointed elsewhere, or made to match anything", () => {
    // An adversarial review killed none of these with the first version of
    // these rows: `if: false` on the step, `WANT="$seen"` before the
    // comparison, `WANT: ""`, `|| true` on the if, a commented-out `exit 1`,
    // and a poll against a different host from the one the sweep loads. Each
    // makes the step pass while measuring nothing, which is the exact failure
    // this step exists to stop.
    const wait = /- name: Wait for[\s\S]*?(?=\n      - name:)/.exec(job![0])![0];
    expect(wait, "the step carries a condition that could switch it off").not.toMatch(/\n        if:/);
    expect((wait.match(/WANT[:=]/g) ?? []).length, "WANT is set more than once").toBe(1);
    expect(wait).toContain("WANT: ${{ github.sha }}");
    expect(wait).not.toMatch(/\|\| true; then|\|\| true ; then/);
    expect(wait).not.toMatch(/#\s*exit 1/);
    expect((wait.match(/exit 1/g) ?? []).length).toBe(1);
  });

  it("polls the same URL the sweep loads", () => {
    const wait = /- name: Wait for[\s\S]*?(?=\n      - name:)/.exec(job![0])![0];
    const sweep = /- name: Sweep\n[\s\S]*?(?=\n      - name:)/.exec(job![0])![0];
    // A poll against example.com and a sweep against the real site would both
    // pass and prove nothing. Both must read the one resolved target.
    expect(wait).toContain("steps.target.outputs.url");
    expect(sweep).toContain("steps.target.outputs.url");
    expect(wait).not.toMatch(/https?:\/\/(?!\$)/);
  });

  it("survives a single failed fetch instead of dying on it", () => {
    // The step runs under bash -eo pipefail, so an unguarded curl in a
    // pipeline kills it on the first 404, DNS blip or 5xx during the alias
    // cutover - with a bare curl error and none of the explicit message this
    // step promises. The fetch must be allowed to fail and be retried.
    const wait = /- name: Wait for[\s\S]*?(?=\n      - name:)/.exec(job![0])![0];
    expect(wait).toMatch(/curl[^\n]*\|\| true|curl[^\n]*\|\|\s*$/m);
    expect(wait).toMatch(/curl -fsSL|curl -fsS -L|--location/);
    expect(wait).toContain("--max-time");
    // And it reads the commit, not some other key that would never match.
    expect(wait).toContain('"commit":');
  });

  it("gives the deployment ten minutes, not zero", () => {
    const wait = /- name: Wait for[\s\S]*?(?=\n      - name:)/.exec(job![0])![0];
    expect(wait).toMatch(/\+ 600 \)\)/);
  });

  it("CONTROL sweeps only after the wait, not before it", () => {
    const waitAt = job![0].indexOf("- name: Wait for");
    const sweepAt = job![0].indexOf("- name: Sweep");
    expect(waitAt).toBeGreaterThan(-1);
    expect(sweepAt).toBeGreaterThan(waitAt);
  });
});

describe("the sweep says which build it measured, not just which one was ready", () => {
  // A pre-flight poll proves the alias answered with the new commit ONCE, from
  // one edge, before the sweep began. Vercel switches an alias per deployment,
  // but a sweep that then loads 41 pages can still be answered by the previous
  // deployment while the switch propagates, and it would report the old
  // build's defects under the new commit's name. So the sweep asserts the
  // commit itself, at the start and again at the end, and the pre-flight poll
  // is no longer the only thing standing between CI and the wrong build.
  const spec = readFileSync("tests/e2e/visual-qa.spec.ts", "utf8");
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");

  it("checks the served commit before any case runs", () => {
    // Mutation found three ways to disable this without failing a weaker
    // version of these rows: skipping the test, moving it after the route
    // loop, and weakening its assertion to one that always holds. The rows
    // below pin the test itself, its position, and the comparison.
    expect(spec).toContain("E2E_EXPECT_COMMIT");
    const preflight = spec.indexOf('test("the sweep is measuring the commit under test"');
    const loop = spec.indexOf("for (const route of ROUTES)");
    expect(preflight, "no pre-flight commit test declared").toBeGreaterThan(-1);
    expect(preflight).toBeLessThan(loop);
  });

  it("CONTROL neither commit guard is skipped", () => {
    expect(spec).not.toMatch(/test\.(skip|fixme)\("the sweep is measuring/);
    expect(spec).not.toMatch(/test\.(skip|fixme)\("the sweep actually ran/);
  });

  it("CONTROL both guards compare for equality, not for anything truthy", () => {
    // .toContain("") and .toBeDefined() both hold for every build on earth.
    expect((spec.match(/\.toBe\(expectedCommit\)/g) ?? []).length).toBe(2);
  });

  it("checks it again after the last case", () => {
    const at = spec.lastIndexOf('test("the sweep actually ran');
    expect(at, "no final sweep-actually-ran test found").toBeGreaterThan(-1);
    const tail = spec.slice(at);
    expect(tail.length).toBeGreaterThan(200);
    expect(tail).toContain("expectedCommit");
  });

  it("CONTROL does nothing when no commit is expected, so a local run still works", () => {
    // Pinning a commit is a CI concern. A developer sweeping localhost has no
    // VERCEL_GIT_COMMIT_SHA, and the sweep must not refuse to run for them.
    // And exactly twice: once per guard. `if (true) return;` in either place
    // disables that guard while leaving this rule's wording intact.
    expect((spec.match(/if \(!expectedCommit\) return;/g) ?? []).length).toBe(2);
    expect(spec).not.toMatch(/if \(true\) return;/);
  });

  it("CI tells the sweep which commit to expect", () => {
    const job = /\n  visual-qa:\n[\s\S]*?(?=\n  [a-z-]+:\n)/.exec(ci)![0];
    const sweep = /- name: Sweep\n[\s\S]*?(?=\n      - name:)/.exec(job)![0];
    expect(sweep).toContain("E2E_EXPECT_COMMIT");
    expect(sweep).toContain("github.sha");
  });
});

describe("the visual QA sweep's own budget", () => {
  const config = readFileSync("playwright.config.ts", "utf8");

  it("gives the sweep more time than the default case", () => {
    // /search?q=Manchester and /node/manchester timed out at all four
    // viewport-and-density combinations on a 30s budget while the other eight
    // routes passed, so eight cases reported a failure having measured nothing.
    // A case that measures nothing is the failure mode this suite exists to
    // avoid, whichever way it then reports.
    const project = /name:\s*"visual-qa",[\s\S]*?\n    \}/.exec(config);
    expect(project, "no visual-qa project found in playwright.config.ts").not.toBeNull();
    const timeout = /timeout:\s*([0-9_]+)/.exec(project![0]);
    expect(timeout, "the visual-qa project declares no timeout of its own").not.toBeNull();
    expect(Number(timeout![1]!.replace(/_/g, ""))).toBeGreaterThanOrEqual(90_000);
  });

  it("keeps the sweep out of the two device projects", () => {
    // It sets its own viewport and device pixel ratio per case, so running it
    // under both device projects ran every case twice at overridden settings.
    expect((config.match(/testIgnore: \/visual-qa/g) ?? []).length).toBe(2);
    expect(config).toContain("testMatch: /visual-qa");
  });

  it("bounds the lazy-image scroll", () => {
    // Unbounded, the walk spent the whole case budget on a tall archive page.
    const spec = readFileSync("tests/e2e/visual-qa.spec.ts", "utf8");
    expect(spec).toContain("maxSteps");
    // And the settle wait after it must not be able to fail the case: a page
    // that never goes idle should still be measured.
    expect(spec).toMatch(/waitForLoadState\("networkidle", \{ timeout: [0-9_]+ \}\)\.catch/);
  });
});

describe("the deployed-site sweep covers the whole suite", () => {
  it("sweeps the whole end-to-end suite, not one spec", () => {
    // For three months the sweep ran `playwright test tests/e2e/visual-qa.spec.ts`,
    // so every other spec was a local run only. A single named spec here means
    // the rest are unguarded again.
    //
    // This row used to require `--reporter` as well. That was wrong: the flag
    // REPLACES the config's reporter list, so requiring it here guaranteed the
    // HTML report the same workflow uploads was never written. The reporter
    // invariant now lives in e2e-failure-evidence.test.ts, which checks what
    // the artifact step actually needs.
    const workflow = readFileSync(".github/workflows/ci.yml", "utf8");
    const sweep = /run: npx playwright test([^\n]*)/.exec(workflow);
    expect(sweep, "no sweep command found in the workflow").not.toBeNull();
    expect(sweep?.[1] ?? "").not.toMatch(/tests\/e2e\/[a-z-]+\.spec\.ts/);
  });

});
