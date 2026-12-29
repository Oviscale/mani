// Seeds the Caribbean / African-Caribbean & Pan-African community of Manchester.
// Every entity is sourced (see the fourth column). Default contributor: Edwin Luther.
// Idempotent. Usage: node --env-file=.env.local scripts/seed-caribbean.ts
import { Pool } from "@neondatabase/serverless";
import { resolveSharedSources, validateSeed, type SeedEntity } from "../src/lib/content/seed-record.ts";

const COMMUNITY = "caribbean-manchester";
const ORIGIN = "caribbean-2026-11";
const CONTRIB = "mani:contrib/edwin-luther";

// Seeds the Caribbean / African-Caribbean & Pan-African community of Manchester.
// Idempotent. Usage: node --env-file=.env.local scripts/seed-caribbean.ts
//
// SOURCES. Each row says how its page relates to its subject, because the
// original four-tuple [label, type, category, sourceUrl] made the URL a
// mandatory positional field and "no source" unexpressible. Rows written under
// that type entered the nearest page that mentioned the subject: Hulme carried
// the article about Moss Side, Ada Phillips the article about Kath Locke,
// Locita Brandy the article about a carnival. The header here used to claim
// "Every entity is sourced (see the fourth column)".
//
// The 20 rows marked `mentions` below were derived, not guessed: for each of
// the 10 shared URLs the row whose label matches the page identifier keeps
// `about` and the rest were downgraded. A mention is still evidence and is
// still stored; it just cannot be presented as a page about the subject, and it
// cannot carry a high evidence tier on its own.
const E: SeedEntity[] = [
  { label: "Moss Side", type: "place", category: "Why You Love Manchester", source: { url: "https://en.wikipedia.org/wiki/Moss_Side", relation: "about" } },
  { label: "Hulme", type: "place", category: "Why You Love Manchester", source: { url: "https://en.wikipedia.org/wiki/Moss_Side", relation: "mentions" } },
  { label: "Chorlton-on-Medlock Town Hall", type: "place", category: "Why You Love Manchester", source: { url: "https://historicengland.org.uk/listing/the-list/list-entry/1283062", relation: "about" } },
  { label: "Kath Locke", type: "person", category: "Political & Community Leaders", source: { url: "https://en.wikipedia.org/wiki/Kath_Locke", relation: "about" } },
  { label: "Elouise Edwards", type: "person", category: "Political & Community Leaders", source: { url: "https://en.wikipedia.org/wiki/Elouise_Edwards", relation: "about" } },
  { label: "Ada Phillips", type: "person", category: "Political & Community Leaders", source: { url: "https://en.wikipedia.org/wiki/Kath_Locke", relation: "mentions" } },
  { label: "Coca Clarke", type: "person", category: "Political & Community Leaders", source: { url: "https://themeteor.org/2018/09/02/black-power-activist-coca-clarke/", relation: "about" } },
  { label: "Len Johnson", type: "person", category: "Political & Community Leaders", source: { url: "https://en.wikipedia.org/wiki/Len_Johnson_(boxer)", relation: "about" } },
  { label: "Ras Makonnen", type: "person", category: "Political & Community Leaders", source: { url: "https://www.racearchive.org.uk/?p=5431", relation: "about" } },
  { label: "Peter Milliard", type: "person", category: "Political & Community Leaders", source: { url: "https://www.racearchive.org.uk/?p=5235", relation: "about" } },
  { label: "Louise Da-Cocodia", type: "person", category: "Political & Community Leaders", source: { url: "https://en.wikipedia.org/wiki/Louise_Da-Cocodia", relation: "about" } },
  { label: "Olive Morris", type: "person", category: "Political & Community Leaders", source: { url: "https://en.wikipedia.org/wiki/Olive_Morris", relation: "about" } },
  { label: "Erinma Bell", type: "person", category: "Political & Community Leaders", source: { url: "https://themeteor.org/2020/10/30/dr-erinma-bell/", relation: "about" } },
  { label: "Locita Brandy", type: "person", category: "Political & Community Leaders", source: { url: "https://en.wikipedia.org/wiki/Manchester_Caribbean_Carnival", relation: "mentions" } },
  { label: "Kwame Nkrumah", type: "person", category: "Political & Community Leaders", source: { url: "https://www.manchester.ac.uk/discover/news/manchesters-role-in-the-african-independence-movement/", relation: "about" } },
  { label: "Jomo Kenyatta", type: "person", category: "Political & Community Leaders", source: { url: "https://www.manchester.ac.uk/discover/news/manchesters-role-in-the-african-independence-movement/", relation: "mentions" } },
  { label: "George Padmore", type: "person", category: "Political & Community Leaders", source: { url: "https://www.mmu.ac.uk/news-and-events/news/story/university-marks-80th-anniversary-historic-fifth-pan-african-congress", relation: "about" } },
  { label: "Ahmed Iqbal Ullah", type: "person", category: "Political & Community Leaders", source: { url: "https://www.library.manchester.ac.uk/aiu-race-centre/about/history/", relation: "about" } },
  { label: "Shirin Hirsch", type: "person", category: "Academia", source: { url: "https://mmu.ac.uk/staff/profile/dr-shirin-hirsch", relation: "about" } },
  { label: "SuAndi", type: "person", category: "Art", source: { url: "https://en.wikipedia.org/wiki/SuAndi", relation: "about" } },
  { label: "Kath Locke Centre", type: "org", category: "Community Groups", source: { url: "https://www.thebiglifegroup.com/service/kath-locke-centre/", relation: "about" } },
  { label: "Abasindi Co-operative", type: "org", category: "Community Groups", source: { url: "https://en.wikipedia.org/wiki/Kath_Locke", relation: "mentions" } },
  { label: "Manchester Black Women's Co-operative", type: "org", category: "Community Groups", source: { url: "https://en.wikipedia.org/wiki/Kath_Locke", relation: "mentions" } },
  { label: "West Indian Sports & Social Club", type: "org", category: "Community Groups", source: { url: "https://britbrief.co.uk/business/property/manchesters-windrush-club-faces-demolition-threat.html", relation: "about" } },
  { label: "Moss Side Millennium Powerhouse", type: "org", category: "Community Groups", source: { url: "https://youthcharter.org/youthwise-project/moss-side-millennium-powerhouse", relation: "about" } },
  { label: "Windrush Millennium Centre", type: "org", category: "Community Groups", source: { url: "https://en.wikipedia.org/wiki/Moss_Side", relation: "mentions" } },
  { label: "Ahmed Iqbal Ullah RACE Centre", type: "org", category: "Academia", source: { url: "https://www.library.manchester.ac.uk/aiu-race-centre/about/history/", relation: "mentions" } },
  { label: "Nigerian Community Greater Manchester", type: "org", category: "Community Groups", source: { url: "https://opencharities.uk/ew/1186245", relation: "about" } },
  { label: "Niamos Centre", type: "org", category: "Community Groups", source: { url: "https://en.wikipedia.org/wiki/Elouise_Edwards", relation: "mentions" } },
  { label: "Arawak Walton Housing Association", type: "org", category: "Community Groups", source: { url: "https://en.wikipedia.org/wiki/Elouise_Edwards", relation: "mentions" } },
  { label: "New International Club", type: "org", category: "Community Groups", source: { url: "https://en.wikipedia.org/wiki/Len_Johnson_(boxer)", relation: "mentions" } },
  { label: "CARISMA", type: "org", category: "Community Groups", source: { url: "https://themeteor.org/2020/10/30/dr-erinma-bell/", relation: "mentions" } },
  { label: "National Black Arts Alliance", type: "org", category: "Art", source: { url: "https://en.wikipedia.org/wiki/SuAndi", relation: "mentions" } },
  { label: "Fifth Pan-African Congress", type: "event", category: "Why You Love Manchester", source: { url: "https://www.manchester.ac.uk/discover/news/manchesters-role-in-the-african-independence-movement/", relation: "mentions" } },
  { label: "Roots Festival", type: "event", category: "Owt Else", source: { url: "https://en.wikipedia.org/wiki/Elouise_Edwards", relation: "mentions" } },
  { label: "Manchester Caribbean Carnival", type: "event", category: "Why You Love Manchester", source: { url: "https://en.wikipedia.org/wiki/Manchester_Caribbean_Carnival", relation: "about" } },
  { label: "1981 Moss Side riot", type: "event", category: "Why You Love Manchester", source: { url: "https://en.wikipedia.org/wiki/1981_Moss_Side_riot", relation: "about" } },
  { label: "Windrush Generations: Manchester Voices", type: "event", category: "Picture Archive", source: { url: "https://www.creativetourist.com/event/windrush-generations-manchester-voices/", relation: "about" } },
  { label: "Red commemorative plaque, 1945 Congress", type: "work", category: "Why You Love Manchester", source: { url: "https://en.wikipedia.org/wiki/Kath_Locke", relation: "mentions" } },
  { label: "In the Shadow of Enoch Powell", type: "work", category: "Books", source: { url: "https://mmu.ac.uk/staff/profile/dr-shirin-hirsch", relation: "mentions" } },
  { label: "Photojournalism and the Moss Side Riots of 1981", type: "work", category: "Books", source: { url: "https://mmu.ac.uk/staff/profile/dr-shirin-hirsch", relation: "mentions" } },
  { label: "SussedBlackWoman", type: "media", category: "Picture Archive", source: { url: "https://en.wikipedia.org/wiki/SuAndi", relation: "mentions" } },
];

// [srcLabel, rel, dstLabel] — "Manchester" resolves to the existing Manchester node.
const L: [string, string, string][] = [
  ["Kath Locke Centre", "in", "Moss Side"], ["Kath Locke Centre", "named after", "Kath Locke"],
  ["Kath Locke", "co-founded", "Abasindi Co-operative"], ["Elouise Edwards", "co-founded", "Abasindi Co-operative"],
  ["Kath Locke", "co-founded", "Manchester Black Women's Co-operative"], ["Manchester Black Women's Co-operative", "became", "Abasindi Co-operative"],
  ["Abasindi Co-operative", "based in", "Moss Side"], ["Kath Locke", "activist in", "Moss Side"], ["Elouise Edwards", "activist in", "Moss Side"],
  ["Ada Phillips", "sister of", "Kath Locke"], ["Coca Clarke", "sister of", "Kath Locke"], ["Coca Clarke", "activist in", "Moss Side"],
  ["Olive Morris", "involved in", "Manchester Black Women's Co-operative"], ["Olive Morris", "studied in", "Manchester"],
  ["Elouise Edwards", "co-founded", "Roots Festival"], ["Elouise Edwards", "chaired", "Niamos Centre"], ["Elouise Edwards", "co-founded", "Arawak Walton Housing Association"],
  ["Arawak Walton Housing Association", "serves", "Moss Side"],
  ["Manchester Caribbean Carnival", "in", "Manchester"], ["Manchester Caribbean Carnival", "procession through", "Moss Side"], ["Manchester Caribbean Carnival", "procession through", "Hulme"],
  ["Locita Brandy", "chaired committee of", "Manchester Caribbean Carnival"],
  ["West Indian Sports & Social Club", "in", "Moss Side"], ["Moss Side Millennium Powerhouse", "in", "Moss Side"], ["Windrush Millennium Centre", "in", "Moss Side"],
  ["Ahmed Iqbal Ullah RACE Centre", "in", "Manchester"], ["Ahmed Iqbal Ullah RACE Centre", "named after", "Ahmed Iqbal Ullah"],
  ["Nigerian Community Greater Manchester", "in", "Manchester"], ["Niamos Centre", "in", "Hulme"],
  ["Len Johnson", "born in", "Manchester"], ["Len Johnson", "co-founded", "New International Club"], ["Len Johnson", "attended", "Fifth Pan-African Congress"], ["New International Club", "in", "Manchester"],
  ["Ras Makonnen", "organised", "Fifth Pan-African Congress"], ["Ras Makonnen", "ran restaurants in", "Manchester"],
  ["Peter Milliard", "organised", "Fifth Pan-African Congress"], ["Peter Milliard", "practised medicine in", "Manchester"],
  ["George Padmore", "organised", "Fifth Pan-African Congress"], ["Kwame Nkrumah", "attended", "Fifth Pan-African Congress"], ["Jomo Kenyatta", "attended", "Fifth Pan-African Congress"],
  ["Fifth Pan-African Congress", "held at", "Chorlton-on-Medlock Town Hall"], ["Fifth Pan-African Congress", "held in", "Manchester"], ["Chorlton-on-Medlock Town Hall", "in", "Manchester"],
  ["Red commemorative plaque, 1945 Congress", "commemorates", "Fifth Pan-African Congress"], ["Kath Locke", "campaigned for", "Red commemorative plaque, 1945 Congress"],
  ["Louise Da-Cocodia", "nurse in", "Manchester"], ["Erinma Bell", "co-founded", "CARISMA"], ["CARISMA", "works in", "Moss Side"],
  ["SuAndi", "born in", "Hulme"], ["SuAndi", "cultural director of", "National Black Arts Alliance"], ["SuAndi", "collaborated on", "SussedBlackWoman"],
  ["Shirin Hirsch", "wrote", "In the Shadow of Enoch Powell"], ["Shirin Hirsch", "wrote", "Photojournalism and the Moss Side Riots of 1981"],
  ["Photojournalism and the Moss Side Riots of 1981", "about", "1981 Moss Side riot"], ["1981 Moss Side riot", "in", "Moss Side"],
  ["Windrush Generations: Manchester Voices", "documents", "Manchester"],
  ["Moss Side", "adjoins", "Hulme"], ["Moss Side", "in", "Manchester"], ["Hulme", "in", "Manchester"],
];

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED;
  if (!url) { console.error(JSON.stringify({ level: "error", msg: "DATABASE_URL_UNPOOLED is not set" })); process.exit(1); }
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  let ents = 0, edges = 0;
  try {
    await client.query(
      "insert into contributors (id, display_name) values ($1, 'Edwin Luther') on conflict (id) do nothing",
      [CONTRIB],
    );
    // Fail closed on a malformed row, and downgrade any second claim on a page
    // already held as the about-source of another entity. Both are reported.
    const problems = validateSeed(E);
    if (problems.length > 0) {
      console.error(JSON.stringify({ level: "error", msg: "caribbean seed rejected", problems }));
      process.exit(1);
    }
    const { resolved: entities, downgraded } = resolveSharedSources(E);
    if (downgraded.length > 0) {
      console.warn(JSON.stringify({ level: "warn", msg: "sources downgraded to mentions", downgraded }));
    }
    for (const { label, type, category, source } of entities) {
      // `source` is the page ABOUT this entity, so a mentions-only page does not
      // go there - that is what made the badge claim more than the page supported.
      // It is kept as a reference instead, so the evidence survives and still
      // counts toward the evidence tier.
      const aboutUrl = source?.relation === "about" ? source.url : null;
      const references = source === undefined || source.relation === "about"
        ? null
        : JSON.stringify([{ kind: "web", title: label, url: source.url, note: `page is ${source.relation}, not about, this subject` }]);
      const r = await client.query(
        `insert into entities (slug, label, type, category, community, content_location, source, references_json, origin_tag, contributor_id, status)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'published')
         on conflict (slug) where superseded_at is null do nothing returning id`,
        [slug(label), label, type, category, COMMUNITY, type === "place" ? label : "Moss Side, Manchester", aboutUrl, references, ORIGIN, CONTRIB],
      );
      if (r.rowCount) ents++;
    }
    for (const [a, rel, b] of L) {
      const r = await client.query(
        `insert into edges (src, dst, rel) select e1.id, e2.id, $3 from entities e1, entities e2
         where e1.slug = $1 and e2.slug = $2
           -- CURRENT versions only. Without this, once any slug has a closed
           -- version the join matches both rows, crosses them, and seeds edges
           -- against history that the graph reader then silently drops.
           and e1.superseded_at is null and e2.superseded_at is null
           and not exists (select 1 from edges x where x.src = e1.id and x.dst = e2.id and x.rel = $3)`,
        [slug(a), slug(b), rel],
      );
      if (r.rowCount) edges++;
    }
    console.log(JSON.stringify({ level: "info", msg: "caribbean seed complete", entitiesInserted: ents, edgesInserted: edges }));
  } finally {
    client.release();
    await pool.end();
  }
}
main().catch((e: unknown) => {
  console.error(JSON.stringify({ level: "error", msg: "caribbean seed failed", error: e instanceof Error ? e.message : String(e) }));
  process.exit(1);
});
