// The gallery builder: which cached files may join an entity's gallery, and what
// manifest scripts/hydrate.ts is handed. Offline: every input is a fixture.
//
// hydrate.ts promotes gallery[0] to media_url, so there are two lists. The
// builder's `gallery` is the ADDITIONS and never holds the lead. The manifest
// entry puts the live lead first, once, or the write would replace it.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { FREE_LICENCES } from "@/lib/content/media-manifest";
import { buildGallery, buildManifest, candidatesFor, depicts } from "../../../scripts/hydrate/build-gallery.mjs";

// Loaded by URL, as image-route-publishable.test.ts does: neither has a declaration file.
const load = (name: string) => import(pathToFileURL(path.join(process.cwd(), "scripts", "hydrate", name)).href);
const { LICENCE } = (await load("image-gates.mjs")) as { LICENCE: Map<string, string> };
const { contentTokens } = (await load("subject-match.mjs")) as { contentTokens: (text: string) => string[] };

const DAY = "2027-01-01";
const sha = (c: string) => c.repeat(40);

function info(name: string, over: Record<string, unknown> = {}) {
  return {
    url: `https://upload.wikimedia.org/wikipedia/commons/a/ab/${name}.jpg?utm_source=x`,
    descriptionUrl: `https://commons.wikimedia.org/wiki/File:${name}.jpg`,
    sha1: sha(name.slice(-1)),
    mime: "image/jpeg",
    width: 800,
    height: 600,
    licenseShort: "CC BY-SA 4.0",
    license: "cc-by-sa-4.0",
    artist: "A. Photographer",
    description: `Manchester Ship Canal seen at point ${name}.`,
    ...over,
  };
}

type Info = ReturnType<typeof info>;

function run(records: Record<string, Info>, opts: { route?: string; lead?: { url: string; sha1?: string } } = {}) {
  const files: Record<string, Info> = {};
  for (const [name, record] of Object.entries(records)) files[`File:${name}.jpg`] = record;
  return buildGallery({
    label: "Manchester Ship Canal",
    candidates: Object.keys(files).map((file) => ({ file, route: opts.route ?? "article image" })),
    files,
    lead: opts.lead ?? null,
    retrievalDate: DAY,
  });
}

const urls = (r: { gallery: { url: string }[] }) => r.gallery.map((g) => g.url.split("/").pop());

describe("licence gate", () => {
  const accepted = [...new Set(LICENCE.values())];

  it("CONTROL: there are accepted licences and the validator knows each one", () => {
    expect(accepted.length).toBeGreaterThanOrEqual(8);
    for (const id of accepted) expect(Object.keys(FREE_LICENCES)).toContain(id);
  });

  it.each(accepted)("includes a file licensed %s", (id) => {
    expect(urls(run({ Canal_1: info("Canal_1", { license: id, licenseShort: undefined }) }))).toEqual(["Canal_1.jpg"]);
  });

  it.each([
    ["Public domain", "pd"],
    ["PD-US", "pd-us"],
    ["CC BY-SA 3.0 igo", "cc-by-sa-3.0-igo"],
    ["Attribution", ""],
    ["", ""],
  ])("excludes %s and keeps its free neighbour", (licenseShort, license) => {
    const r = run({ Canal_1: info("Canal_1", { licenseShort, license }), Canal_2: info("Canal_2") });
    expect(urls(r)).toEqual(["Canal_2.jpg"]);
    expect(r.refused).toHaveLength(1);
  });
});

describe("size, dedupe and route gates", () => {
  it("excludes a file under 400px and keeps one at 400px", () => {
    const r = run({ Canal_1: info("Canal_1", { width: 399 }), Canal_2: info("Canal_2", { width: 400 }) });
    expect(urls(r)).toEqual(["Canal_2.jpg"]);
  });

  it("collapses two files with the same sha1 into one", () => {
    const r = run({ Canal_1: info("Canal_1"), Canal_2: info("Canal_2", { sha1: sha("1") }) });
    expect(urls(r)).toEqual(["Canal_1.jpg"]);
  });

  it("never publishes a file from the suggest-only search route", () => {
    const records = { Canal_1: info("Canal_1") };
    expect(run(records).gallery).toHaveLength(1);
    const r = run(records, { route: "commons search" });
    expect(r.gallery).toEqual([]);
    expect(r.refused[0]?.why).toMatch(/suggest/);
  });

  it("excludes a file that does not depict the subject", () => {
    const r = run({
      Hall_1: info("Hall_1", { description: "Manchester Town Hall clock tower." }),
      Canal_2: info("Canal_2"),
    });
    expect(urls(r)).toEqual(["Canal_2.jpg"]);
  });

  it("excludes a file the validator would quarantine, so the count is what gets written", () => {
    const r = run({
      Canal_1: info("Canal_1", { artist: "unknown" }),
      Canal_2: info("Canal_2"),
    });
    expect(urls(r)).toEqual(["Canal_2.jpg"]);
  });
});

describe("the lead image", () => {
  const records = { Canal_1: info("Canal_1"), Canal_2: info("Canal_2") };

  it("never appears in the additions, by URL with or without tracking", () => {
    const r = run(records, { lead: { url: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Canal_1.jpg" } });
    expect(urls(r)).toEqual(["Canal_2.jpg"]);
  });

  it("never appears as a resized thumbnail of the same file", () => {
    const r = run(records, {
      lead: { url: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Canal_1.jpg/1600px-Canal_1.jpg" },
    });
    expect(urls(r)).toEqual(["Canal_2.jpg"]);
  });

  it("never appears under another name with the same sha1", () => {
    const r = run(records, { lead: { url: "https://upload.wikimedia.org/other.jpg", sha1: sha("1") } });
    expect(urls(r)).toEqual(["Canal_2.jpg"]);
  });
});

describe("candidates from the cached article", () => {
  it("names the Wikidata P18 file and the article's own files, skipping furniture", () => {
    const got = candidatesFor(
      { files: ["File:Canal 1.jpg", "File:Commons-logo.svg", "File:Flag of England.png"], wikidata: "Q1" },
      { "claims:Q1": { claims: { P18: [{ mainsnak: { datavalue: { value: "Canal 9.jpg" } } }] } } },
    );
    expect(got).toEqual([
      { file: "File:Canal 9.jpg", route: "wikidata P18" },
      { file: "File:Canal 1.jpg", route: "article image" },
    ]);
  });
});

describe("the manifest handed to hydrate.ts", () => {
  const files = {
    "File:Canal_1.jpg": info("Canal_1"),
    "File:Canal_2.jpg": info("Canal_2"),
    "File:Canal_3.jpg": info("Canal_3"),
    "File:Bad_4.jpg": info("Bad_4", { license: "pd", licenseShort: "Public domain" }),
  };
  const node = (title: string, names: string[]) => ({ title, files: names });
  const references = [{ kind: "web", title: "t", url: "https://example.org", accessed: DAY }];
  const row = (slug: string, label: string, media_url: string | null) => ({
    slug, label, media_url, summary: `The live summary of ${label}, kept exactly as it is.`,
    references_json: references, gallery: [],
  });
  const leadRecord = {
    url: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Canal_1.jpg",
    source_url: "https://commons.wikimedia.org/wiki/File:Canal_1.jpg",
    alt: "The lead picture of the canal.", caption: "The lead picture of the canal.",
    license: "cc-by-sa-4.0", sha1: sha("1"), attribution: "A. Photographer", retrieval_date: DAY,
  };
  const build = (live: ReturnType<typeof row>[], nodes: Record<string, ReturnType<typeof node>>, leads = {}) =>
    buildManifest({ expanded: { nodes, files, properties: {} }, sources: [], live, leads, retrievalDate: DAY });
  const all = ["File:Canal_1.jpg", "File:Canal_2.jpg", "File:Canal_3.jpg", "File:Bad_4.jpg"];

  it("puts the live lead first and once, then the additions, with the live text untouched", () => {
    const live = row("canal", "Manchester Ship Canal", leadRecord.url);
    const out = build([live], { canal: node("Manchester Ship Canal", all) }, { canal: leadRecord });
    expect(out.manifest).toHaveLength(1);
    const entry = out.manifest[0]!;
    expect(urls(entry)).toEqual(["Canal_1.jpg", "Canal_2.jpg", "Canal_3.jpg"]);
    expect(entry.gallery[0]?.alt).toBe(leadRecord.alt);
    expect(entry.summary).toBe(live.summary);
    expect(entry.references).toEqual(references);
    expect(out.report[0]).toMatchObject({ slug: "canal", status: "written", added: 2, total: 3 });
  });

  it("gives an entity with no lead its gallery, the first becoming the lead", () => {
    const out = build([row("canal", "Manchester Ship Canal", null)], { canal: node("Manchester Ship Canal", all) });
    expect(out.manifest[0]?.gallery).toHaveLength(3);
    expect(out.report[0]).toMatchObject({ added: 3, total: 3 });
  });

  it("reports a node whose files all fail, rather than dropping it", () => {
    const out = build(
      [row("canal", "Manchester Ship Canal", null)],
      { canal: node("Manchester Ship Canal", ["File:Bad_4.jpg"]) },
    );
    expect(out.manifest).toEqual([]);
    expect(out.report).toMatchObject([{ slug: "canal", status: "no passing file", added: 0, total: 0 }]);
  });

  it("holds back an entity whose live lead cannot be rebuilt, because writing would replace it", () => {
    const out = build(
      [row("canal", "Manchester Ship Canal", "https://upload.wikimedia.org/x/Other.jpg")],
      { canal: node("Manchester Ship Canal", all) },
      { canal: leadRecord },
    );
    expect(out.manifest).toEqual([]);
    expect(out.report[0]?.status).toBe("lead cannot be rebuilt");
  });

  // The live row already carries the lead's full record in gallery[0], but the
  // database has never stored a retrieval_date there, so demanding a manifest
  // record held back 28 rows - `manchester`, the front-page entity, among them.
  // The date that belongs on it is the date the row was hydrated, not today.
  const liveLead = {
    url: leadRecord.url, source_url: leadRecord.source_url, alt: leadRecord.alt,
    caption: leadRecord.caption, license: leadRecord.license, sha1: leadRecord.sha1,
    attribution: leadRecord.attribution,
  };

  it("rebuilds the lead from the live row when no manifest record exists for it", () => {
    const live = { ...row("canal", "Manchester Ship Canal", leadRecord.url), gallery: [liveLead], hydrated_at: "2026-12-14T09:00:00.000Z" };
    const out = build([live as never], { canal: node("Manchester Ship Canal", all) });
    expect(out.report[0]?.status).toBe("written");
    expect(out.manifest[0]?.gallery[0]?.url).toBe(leadRecord.url);
  });

  it("dates the rebuilt lead from the row's own hydration, not from today", () => {
    const live = { ...row("canal", "Manchester Ship Canal", leadRecord.url), gallery: [liveLead], hydrated_at: "2026-12-14T09:00:00.000Z" };
    const out = build([live as never], { canal: node("Manchester Ship Canal", all) });
    expect(out.manifest[0]?.gallery[0]?.retrieval_date).toBe("2026-12-14");
  });

  it("falls back to the run date when the row records no hydration date", () => {
    const live = { ...row("canal", "Manchester Ship Canal", leadRecord.url), gallery: [liveLead] };
    const out = build([live as never], { canal: node("Manchester Ship Canal", all) });
    expect(out.manifest[0]?.gallery[0]?.retrieval_date).toBe(DAY);
  });

  // The database stores the licence LABEL ("CC BY-SA 3.0"); the validator only
  // accepts the machine id ("cc-by-sa-3.0"). All 28 held rows carried a label.
  it("maps the live lead's licence label to the id the validator accepts", () => {
    const live = {
      ...row("canal", "Manchester Ship Canal", leadRecord.url),
      gallery: [{ ...liveLead, license: "CC BY-SA 4.0" }],
      hydrated_at: "2026-12-14T09:00:00.000Z",
    };
    const out = build([live as never], { canal: node("Manchester Ship Canal", all) });
    expect(out.report[0]?.status).toBe("written");
    expect(out.manifest[0]?.gallery[0]?.license).toBe("cc-by-sa-4.0");
  });

  it("holds back a live lead whose licence is not a recognised free one", () => {
    const live = {
      ...row("canal", "Manchester Ship Canal", leadRecord.url),
      gallery: [{ ...liveLead, license: "All rights reserved" }],
    };
    const out = build([live as never], { canal: node("Manchester Ship Canal", all) });
    expect(out.report[0]?.status).toBe("lead cannot be rebuilt");
  });

  it("still holds back a live lead that cannot pass the validator even with a date", () => {
    const live = {
      ...row("canal", "Manchester Ship Canal", leadRecord.url),
      gallery: [{ ...liveLead, alt: "" }],
    };
    const out = build([live as never], { canal: node("Manchester Ship Canal", all) });
    expect(out.report[0]?.status).toBe("lead cannot be rebuilt");
  });

  it("holds back a row that already has its own gallery", () => {
    const live = { ...row("canal", "Manchester Ship Canal", null), gallery: [{ url: "https://upload.wikimedia.org/h.jpg" }] };
    const out = build([live as never], { canal: node("Manchester Ship Canal", all) });
    expect(out.report[0]?.status).toBe("already has a gallery");
  });

  it("takes nothing from an article about something else", () => {
    const out = build([row("canal", "Manchester Ship Canal", null)], { canal: node("Bridgewater Hall", all) });
    expect(out.report[0]?.status).toBe("article is not about this subject");
  });

  it("takes nothing when two nodes share one article", () => {
    const out = build(
      [row("a", "Manchester Ship Canal", null), row("b", "Manchester Ship Canal", null)],
      { a: node("Manchester Ship Canal", all), b: node("Manchester Ship Canal", all) },
    );
    expect(out.report.map((r) => r.status)).toEqual(Array(2).fill("article is not about this subject"));
  });
});

// find-images.mjs cannot be imported (it runs on import), so depicts() is a
// re-implementation. This evaluates the ORIGINAL's source and compares answers.
describe("depicts() agrees with find-images.mjs", () => {
  const src = readFileSync(path.join("scripts", "hydrate", "find-images.mjs"), "utf8").replace(/\r/g, "");
  const block = /const STOP = new Set[\s\S]*?\nfunction depicts\([\s\S]*?\n}\n/.exec(src)?.[0] ?? "";
  const normalise = /const normalise = .*\n/.exec(src)?.[0] ?? "";
  const original = new Function("contentTokens",
    `${normalise}const words = (s) => contentTokens(String(s));\n${block}return depicts;`)(contentTokens) as typeof depicts;

  const FIXTURE: [string, string, string][] = [
    ["Manchester Ship Canal", "File:Manchester_Ship_Canal.jpg", ""],
    ["Manchester Ship Canal", "Manchester Town Hall.jpg", ""],
    ["Chetham's School of Music", "Chethams School Manchester.jpg", ""],
    ["Castlefield", "Castlefield Basin, Manchester.jpg", ""],
    ["Afflecks", "Afflecks Tree, Lancashire.jpg", ""],
    ["The Wall", "photo.jpg", "a wall"],
    ["The of", "the of.jpg", ""],
    ["Band on the Wall", "IMG 1.jpg", "The Band on the Wall venue"],
    ["Moss Side Baptist Church", "Page Moss Lane Baptist Church.jpg", ""],
    ["U2", "U2 live.jpg", ""],
  ];

  it("CONTROL: the original was found and the fixture gets both answers", () => {
    expect(block).toContain("function depicts");
    const answers = FIXTURE.map(([l, f, d]) => original(l, f, d, false));
    expect(new Set(answers)).toEqual(new Set([true, false]));
  });

  it.each(FIXTURE)("%s / %s", (label, file, description) => {
    for (const strict of [true, false]) {
      expect(depicts(label, file, description, strict)).toBe(original(label, file, description, strict));
    }
  });
});
