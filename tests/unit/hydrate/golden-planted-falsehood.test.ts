// The golden end-to-end test: a body carrying a sentence its sources contradict
// must not reach a manifest.
//
// Phase 1.6 of MANI-PAUSE-AND-RESET. This is the defect the whole pause exists
// for. On 2027-01-01, 102 generated bodies cleared every word-level check and at
// least six stated things their own cited sources contradict - "the screenplay
// and production were overseen by Burgess" when no source contains "oversaw",
// "Alex's parents feign illness to avoid school" when the source says Alex feigns
// illness TO his parents. Every name and date in those sentences is on the page;
// only the relation is invented, and no lexical gate can see that.
//
// So the fixtures here deliberately pass every lexical gate: the report says
// zero ungrounded sentences, zero invented years, zero uncited sentences, zero
// banned phrases. The only thing standing between the falsehood and the manifest
// is the judge verdict, and that is exactly what this test pins.
//
// Offline by construction: the judge verdict is a recorded fixture, replayed.
// Nothing here calls a model (Phase 1.5).
import { describe, expect, it, beforeAll } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";

const HYDRATE = path.join(process.cwd(), "scripts", "hydrate");
const BUILD = path.join(HYDRATE, "build-manifests.mjs");
const hash = (text: string) => createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16);

const FALSE_SENTENCE =
  "The screenplay and production were overseen by Burgess throughout 1971.[1]";
const CLEAN_BODY =
  "Manchester Town Hall is a Victorian building on Albert Square.[1] It was designed by "
  + "Alfred Waterhouse and opened in 1877.[1] The building is Grade I listed.[2]";
const FALSE_BODY =
  "A Clockwork Orange is a 1971 film directed by Stanley Kubrick.[1] " + FALSE_SENTENCE;

const article = (title: string) => ({
  slug: title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  label: title,
  resolvedTitle: title,
  category: "Building",
  // Eligibility needs an article of at least 400 characters.
  extract: `${title} is a subject with a readable article. `.repeat(12),
  imageFile: null,
});

const cleanReport = (slug: string, body: string) => ({
  slug,
  bodyHash: hash(body),
  layerIgnoringImages: 1,
  ungrounded: 0,
  inventedYears: 0,
  uncitedSentences: 0,
  bannedPhrases: [],
  markersOutOfRange: 0,
});

const reference = { kind: "wikipedia", title: "T", url: "https://example.org/a", publisher: "P", accessed: "2027-01-01" };

/** Runs the real build-manifests.mjs in a throwaway working directory. */
function buildWith(judgeVerdictForFalseBody: "pass" | "fail") {
  const dir = mkdtempSync(path.join(tmpdir(), "mani-golden-"));
  mkdirSync(path.join(dir, "data", "manifests"), { recursive: true });
  const write = (name: string, value: unknown) =>
    writeFileSync(path.join(dir, name), JSON.stringify(value, null, 1));

  const clean = article("Manchester Town Hall");
  const planted = article("A Clockwork Orange");

  write("sources.json", [clean, planted]);
  write("expanded.json", { files: {} });
  write("lead.json", {});
  write("prose.json", [
    { slug: clean.slug, body: CLEAN_BODY, provider: "fixture", references: [reference] },
    { slug: planted.slug, body: FALSE_BODY, provider: "fixture", references: [reference] },
  ]);
  write("report.json", [cleanReport(clean.slug, CLEAN_BODY), cleanReport(planted.slug, FALSE_BODY)]);
  write("judge.json", {
    [clean.slug]: { slug: clean.slug, bodyHash: hash(CLEAN_BODY), verdict: "pass", refused: 0, sentences: 3 },
    [planted.slug]: {
      slug: planted.slug, bodyHash: hash(FALSE_BODY), verdict: judgeVerdictForFalseBody,
      refused: judgeVerdictForFalseBody === "fail" ? 1 : 0, sentences: 2,
      refusedSentences: judgeVerdictForFalseBody === "fail"
        ? [{ sentence: FALSE_SENTENCE, ok: false, why: "no source says Burgess oversaw the production" }]
        : [],
    },
  });

  // The marker must match the validator it was produced against, so it is
  // computed here rather than copied.
  write("control-marker.json", {
    pass: true,
    // Read as a string, matching how build-manifests.mjs hashes it. Passing the
    // Buffer works at runtime but does not typecheck, and the two must agree
    // byte for byte or the marker is rejected as "a DIFFERENT validator".
    validator: createHash("sha256").update(readFileSync(path.join(HYDRATE, "validate-prose.mjs"), "utf8"), "utf8").digest("hex"),
    at: new Date().toISOString(),
  });

  execFileSync(process.execPath, [
    BUILD,
    "--sources", path.join(dir, "sources.json"),
    "--expanded", path.join(dir, "expanded.json"),
    "--lead", path.join(dir, "lead.json"),
    "--prose", path.join(dir, "prose.json"),
    "--report", path.join(dir, "report.json"),
    "--judge", path.join(dir, "judge.json"),
    "--control-marker", path.join(dir, "control-marker.json"),
    "--batch", "99",
  ], { cwd: dir, stdio: "pipe", encoding: "utf8" });

  const raw = readFileSync(path.join(dir, "data", "manifests", "wiki-batch-99.json"), "utf8");
  return { raw, entries: JSON.parse(raw) as Array<{ slug: string; summary: string }> };
}

describe("a planted falsehood does not reach the manifest", () => {
  let refused: ReturnType<typeof buildWith>;
  beforeAll(() => { refused = buildWith("fail"); });

  it("the clean body is published, so the pipeline is doing its job at all", () => {
    // Without this the test would pass if build-manifests wrote an empty file.
    expect(refused.entries.map((e) => e.slug)).toContain("manchester-town-hall");
  });

  it("the body the judge refused is not in the manifest", () => {
    expect(refused.entries.map((e) => e.slug)).not.toContain("a-clockwork-orange");
  });

  it("the false sentence appears nowhere in the manifest file", () => {
    expect(refused.raw).not.toContain("overseen by Burgess");
  });

  it("CONTROL - the judge verdict is what excluded it, not something incidental", () => {
    // The same fixtures with the verdict flipped to pass must let it through.
    // Without this row the entry could be missing for an unrelated reason - a
    // failed subject match, an ineligible article - and the test above would
    // still be green while the judge gate did nothing.
    const passed = buildWith("pass");
    expect(passed.entries.map((e) => e.slug)).toContain("a-clockwork-orange");
    expect(passed.raw).toContain("overseen by Burgess");
  });
});
