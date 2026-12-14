// The node page's provenance rail, "Evidenced" chip and references heading,
// rendered for real rather than pinned by source text.
//
// Why: an adversarial review showed that printing stats.total where the page
// prints sources.distinct (the references heading in page.tsx) survived the
// whole suite, because the only coverage was a string match on the file. A live
// regression showed the same thing in production: pages read "0 distinct
// sources" beside real references. These tests call NodePage, render the element
// tree it returns with react-dom/server, and read the markup back, so a swapped
// number, a lost link or a chip lit when it should be dark fails an assertion.
//
// Fixtures are mutually distinct on purpose (5 listed, 3 distinct, 2 cited). If
// two of the numbers coincide, swapping one for another proves nothing.
//
// Only the database boundary is mocked: the two content-repo fetches. Next's
// request-scoped headers() and notFound() are stubbed because they need a live
// request. There is no database and no network.

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EntityRow, WikiReference } from "@/lib/graph/shape";

const db = vi.hoisted(() => ({
  fetchPublishedEntity: vi.fn(),
  fetchEntityRelations: vi.fn(),
}));

vi.mock("@/lib/db/content-repo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/content-repo")>()),
  fetchPublishedEntity: db.fetchPublishedEntity,
  fetchEntityRelations: db.fetchEntityRelations,
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import NodePage from "@/app/node/[slug]/page";

function web(title: string, url: string): WikiReference {
  return { kind: "web", title, url };
}

/** A book with an author and no link: a well-formed OFFLINE source. */
function book(author: string, title: string): WikiReference {
  return { kind: "book", title, author };
}

function entity(over: Partial<EntityRow> = {}): EntityRow {
  const base: EntityRow = {
    id: 1,
    slug: "fixture-node",
    label: "Fixture Node",
    type: "place",
    category: "places",
    community: null,
    content_location: "Ancoats",
    temporal_from: null,
    temporal_to: null,
    source: null,
    contributor_id: null,
    recorded_at: "2026-12-01T00:00:00Z",
    superseded_at: null,
    supersedes: null,
    origin_tag: "test",
    status: "published",
    summary: null,
    references_json: [],
    hydrated_at: null,
  };
  return { ...base, ...over };
}

async function renderNode(over: Partial<EntityRow> = {}): Promise<string> {
  db.fetchPublishedEntity.mockResolvedValue(entity(over));
  const tree = await NodePage({ params: Promise.resolve({ slug: "fixture-node" }) });
  return renderToStaticMarkup(tree);
}

/** Visible text: tags removed, whitespace collapsed. */
function plain(html: string): string {
  return html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

function refsHeading(html: string): string {
  const m = /<h2 id="nd-refs-h">([\s\S]*?)<\/h2>/.exec(html);
  if (!m) throw new Error("references heading not rendered");
  return plain(m[1]!);
}

function chip(html: string): { tone: string; label: string } {
  const m = /<span class="nd-chip nd-chip--(ok|warn)">([\s\S]*?)<\/span><\/div>/.exec(html);
  if (!m) throw new Error("status chip not rendered");
  return { tone: m[1]!, label: plain(m[2]!).replace(/^[●○]\s*/, "") };
}

function railBig(html: string): string {
  const m = /<dl class="nd-big">([\s\S]*?)<\/dl>/.exec(html);
  if (!m) throw new Error("provenance rail counts not rendered");
  return m[1]!;
}

/** The inner markup of the rail's "Source" value. */
function sourceCell(html: string): string {
  const m = /<dt>Source<\/dt><dd>([\s\S]*?)<\/dd>/.exec(html);
  if (!m) throw new Error("provenance Source row not rendered");
  return m[1]!;
}

function refItem(html: string, n: number): string | null {
  const m = new RegExp(`<li id="ref-${n}">([\\s\\S]*?)</li>`).exec(html);
  return m ? m[1]! : null;
}

// Five listed, three distinct, two cited. Ref 1 and ref 3 are cited; ref 2 repeats
// ref 1 and ref 5 repeats ref 4, so they add to the list but not the count. Ref 3
// is an offline book, so it is distinct without a link.
const FIVE_THREE_TWO: WikiReference[] = [
  web("Alpha Survey", "https://alpha.example/survey"),
  web("Alpha Survey", "https://alpha.example/survey"),
  book("Ann Author", "Beta History"),
  web("Gamma Archive", "https://gamma.example/archive"),
  web("Gamma Archive", "https://gamma.example/archive"),
];
const FIVE_THREE_TWO_BODY = "Lead claim.[1]\n\n## History\n\nA second claim.[3]";

beforeEach(() => {
  db.fetchEntityRelations.mockResolvedValue([]);
});

describe("node page - references heading", () => {
  it("states listed, distinct and cited as three independent numbers", async () => {
    const html = await renderNode({ summary: FIVE_THREE_TWO_BODY, references_json: FIVE_THREE_TWO });
    expect(refsHeading(html)).toBe("References 5 listed, 3 distinct sources, 2 cited in the text");
  });

  it("CONTROL the list renders all five entries, not only the distinct three", async () => {
    const html = await renderNode({ summary: FIVE_THREE_TWO_BODY, references_json: FIVE_THREE_TWO });
    for (let n = 1; n <= 5; n += 1) expect(refItem(html, n)).not.toBeNull();
    expect(refItem(html, 6)).toBeNull();
  });

  it("uses the singular 'source' for exactly one distinct source", async () => {
    const refs = [web("Alpha Survey", "https://alpha.example/survey"), web("Alpha Survey", "https://alpha.example/survey")];
    const html = await renderNode({ summary: "Only claim.[1]", references_json: refs });
    expect(refsHeading(html)).toBe("References 2 listed, 1 distinct source, 1 cited in the text");
  });

  it("uses the plural 'sources' for two distinct sources", async () => {
    const refs = [web("Alpha Survey", "https://alpha.example/survey"), web("Beta Survey", "https://beta.example/survey")];
    const html = await renderNode({ summary: "Claim.[1]", references_json: refs });
    expect(refsHeading(html)).toBe("References 2 listed, 2 distinct sources, 1 cited in the text");
  });

  it("CONTROL omits the counts line when there are no references", async () => {
    const html = await renderNode({ summary: "Lead only.", references_json: [] });
    expect(refsHeading(html)).toBe("References");
    expect(html).toContain('<p class="nd-empty">No references recorded yet.</p>');
  });
});

describe("node page - Evidenced chip", () => {
  it("is lit by a provenance source alone", async () => {
    const html = await renderNode({ source: "https://primary.example/record", references_json: [] });
    expect(chip(html)).toEqual({ tone: "ok", label: "Evidenced" });
  });

  it("is lit by one distinct well-formed reference alone", async () => {
    const html = await renderNode({ source: null, references_json: [web("Alpha Survey", "https://alpha.example/survey")] });
    expect(chip(html)).toEqual({ tone: "ok", label: "Evidenced" });
  });

  it("CONTROL is dark when there is no source and no reference", async () => {
    const html = await renderNode({ source: null, references_json: [] });
    expect(chip(html)).toEqual({ tone: "warn", label: "Unverified" });
  });

  it("CONTROL is dark when the only reference is a link with no title", async () => {
    const html = await renderNode({ source: null, references_json: [{ kind: "web", title: "", url: "https://alpha.example/survey" }] });
    expect(chip(html)).toEqual({ tone: "warn", label: "Unverified" });
  });

  it("CONTROL is dark when the only reference is a bare title with no link, author or publisher", async () => {
    const html = await renderNode({ source: null, references_json: [{ kind: "book", title: "Some Book" }] });
    expect(chip(html)).toEqual({ tone: "warn", label: "Unverified" });
  });

  it("CONTROL is dark when the provenance source is a javascript: link", async () => {
    const html = await renderNode({ source: "javascript:alert(1)", references_json: [] });
    expect(chip(html)).toEqual({ tone: "warn", label: "Unverified" });
  });
});

describe("node page - provenance rail", () => {
  it("shows the distinct-source tile with the distinct count, not the list length", async () => {
    const html = await renderNode({ summary: FIVE_THREE_TWO_BODY, references_json: FIVE_THREE_TWO });
    expect(railBig(html)).toContain("<dd>3</dd><dt>distinct sources</dt>");
    expect(railBig(html)).not.toContain("<dd>5</dd>");
  });

  it("CONTROL shows no distinct-source tile when no reference is distinct", async () => {
    const html = await renderNode({ references_json: [{ kind: "book", title: "Some Book" }] });
    expect(railBig(html)).not.toContain("distinct source");
  });

  it("points the Source link at the later reference when the first is an offline book", async () => {
    const refs = [book("Ann Author", "Beta History"), web("Gamma Archive", "https://later.example/page")];
    const html = await renderNode({ source: null, references_json: refs });
    expect(sourceCell(html)).toBe('<a href="https://later.example/page" target="_blank" rel="noreferrer">later.example</a>');
  });

  it("prefers the entity's own provenance source over a reference link", async () => {
    const refs = [web("Gamma Archive", "https://later.example/page")];
    const html = await renderNode({ source: "https://primary.example/record", references_json: refs });
    expect(sourceCell(html)).toBe('<a href="https://primary.example/record" target="_blank" rel="noreferrer">primary.example</a>');
  });

  it("CONTROL shows Evidence unavailable when the only source is offline", async () => {
    const html = await renderNode({ source: null, references_json: [book("Ann Author", "Beta History")] });
    expect(sourceCell(html)).toBe('<span class="nd-missing">Evidence unavailable</span>');
  });
});

describe("node page - reference list entries", () => {
  it("lists a reference with an author and no url, and counts it as a distinct source", async () => {
    const html = await renderNode({ source: null, references_json: [book("Alan Kidd", "Manchester: A History")] });
    expect(refsHeading(html)).toBe("References 1 listed, 1 distinct source, 0 cited in the text");
    expect(refItem(html, 1)).toContain("Alan Kidd, <cite>Manchester: A History</cite>");
    expect(railBig(html)).toContain("<dd>1</dd><dt>distinct source</dt>");
  });

  it("CONTROL lists a bare-title reference but does not count it", async () => {
    const html = await renderNode({ source: null, references_json: [{ kind: "book", title: "Some Book" }] });
    expect(refsHeading(html)).toBe("References 1 listed, 0 distinct sources, 0 cited in the text");
    expect(refItem(html, 1)).toContain("<cite>Some Book</cite>");
  });
});
