// Seeds the Caribbean / African-Caribbean & Pan-African community of Manchester.
// Every entity is sourced (see the fourth column). Default contributor: Edwin Luther.
// Idempotent. Usage: node --env-file=.env.local scripts/seed-caribbean.ts
import { Pool } from "@neondatabase/serverless";

const COMMUNITY = "caribbean-manchester";
const ORIGIN = "caribbean-2026-11";
const CONTRIB = "mani:contrib/edwin-luther";

// [label, type, category, sourceUrl]
const E: [string, string, string, string][] = [
  ["Moss Side", "place", "Why You Love Manchester", "https://en.wikipedia.org/wiki/Moss_Side"],
  ["Hulme", "place", "Why You Love Manchester", "https://en.wikipedia.org/wiki/Moss_Side"],
  ["Chorlton-on-Medlock Town Hall", "place", "Why You Love Manchester", "https://historicengland.org.uk/listing/the-list/list-entry/1283062"],
  ["Kath Locke", "person", "Political & Community Leaders", "https://en.wikipedia.org/wiki/Kath_Locke"],
  ["Elouise Edwards", "person", "Political & Community Leaders", "https://en.wikipedia.org/wiki/Elouise_Edwards"],
  ["Ada Phillips", "person", "Political & Community Leaders", "https://en.wikipedia.org/wiki/Kath_Locke"],
  ["Coca Clarke", "person", "Political & Community Leaders", "https://themeteor.org/2018/09/02/black-power-activist-coca-clarke/"],
  ["Len Johnson", "person", "Political & Community Leaders", "https://en.wikipedia.org/wiki/Len_Johnson_(boxer)"],
  ["Ras Makonnen", "person", "Political & Community Leaders", "https://www.racearchive.org.uk/?p=5431"],
  ["Peter Milliard", "person", "Political & Community Leaders", "https://www.racearchive.org.uk/?p=5235"],
  ["Louise Da-Cocodia", "person", "Political & Community Leaders", "https://en.wikipedia.org/wiki/Louise_Da-Cocodia"],
  ["Olive Morris", "person", "Political & Community Leaders", "https://en.wikipedia.org/wiki/Olive_Morris"],
  ["Erinma Bell", "person", "Political & Community Leaders", "https://themeteor.org/2020/10/30/dr-erinma-bell/"],
  ["Locita Brandy", "person", "Political & Community Leaders", "https://en.wikipedia.org/wiki/Manchester_Caribbean_Carnival"],
  ["Kwame Nkrumah", "person", "Political & Community Leaders", "https://www.manchester.ac.uk/discover/news/manchesters-role-in-the-african-independence-movement/"],
  ["Jomo Kenyatta", "person", "Political & Community Leaders", "https://www.manchester.ac.uk/discover/news/manchesters-role-in-the-african-independence-movement/"],
  ["George Padmore", "person", "Political & Community Leaders", "https://www.mmu.ac.uk/news-and-events/news/story/university-marks-80th-anniversary-historic-fifth-pan-african-congress"],
  ["Ahmed Iqbal Ullah", "person", "Political & Community Leaders", "https://www.library.manchester.ac.uk/aiu-race-centre/about/history/"],
  ["Shirin Hirsch", "person", "Academia", "https://mmu.ac.uk/staff/profile/dr-shirin-hirsch"],
  ["SuAndi", "person", "Art", "https://en.wikipedia.org/wiki/SuAndi"],
  ["Kath Locke Centre", "org", "Community Groups", "https://www.thebiglifegroup.com/service/kath-locke-centre/"],
  ["Abasindi Co-operative", "org", "Community Groups", "https://en.wikipedia.org/wiki/Kath_Locke"],
  ["Manchester Black Women's Co-operative", "org", "Community Groups", "https://en.wikipedia.org/wiki/Kath_Locke"],
  ["West Indian Sports & Social Club", "org", "Community Groups", "https://britbrief.co.uk/business/property/manchesters-windrush-club-faces-demolition-threat.html"],
  ["Moss Side Millennium Powerhouse", "org", "Community Groups", "https://youthcharter.org/youthwise-project/moss-side-millennium-powerhouse"],
  ["Windrush Millennium Centre", "org", "Community Groups", "https://en.wikipedia.org/wiki/Moss_Side"],
  ["Ahmed Iqbal Ullah RACE Centre", "org", "Academia", "https://www.library.manchester.ac.uk/aiu-race-centre/about/history/"],
  ["Nigerian Community Greater Manchester", "org", "Community Groups", "https://opencharities.uk/ew/1186245"],
  ["Niamos Centre", "org", "Community Groups", "https://en.wikipedia.org/wiki/Elouise_Edwards"],
  ["Arawak Walton Housing Association", "org", "Community Groups", "https://en.wikipedia.org/wiki/Elouise_Edwards"],
  ["New International Club", "org", "Community Groups", "https://en.wikipedia.org/wiki/Len_Johnson_(boxer)"],
  ["CARISMA", "org", "Community Groups", "https://themeteor.org/2020/10/30/dr-erinma-bell/"],
  ["National Black Arts Alliance", "org", "Art", "https://en.wikipedia.org/wiki/SuAndi"],
  ["Fifth Pan-African Congress", "event", "Why You Love Manchester", "https://www.manchester.ac.uk/discover/news/manchesters-role-in-the-african-independence-movement/"],
  ["Roots Festival", "event", "Owt Else", "https://en.wikipedia.org/wiki/Elouise_Edwards"],
  ["Manchester Caribbean Carnival", "event", "Why You Love Manchester", "https://en.wikipedia.org/wiki/Manchester_Caribbean_Carnival"],
  ["1981 Moss Side riot", "event", "Why You Love Manchester", "https://en.wikipedia.org/wiki/1981_Moss_Side_riot"],
  ["Windrush Generations: Manchester Voices", "event", "Picture Archive", "https://www.creativetourist.com/event/windrush-generations-manchester-voices/"],
  ["Red commemorative plaque, 1945 Congress", "work", "Why You Love Manchester", "https://en.wikipedia.org/wiki/Kath_Locke"],
  ["In the Shadow of Enoch Powell", "work", "Books", "https://mmu.ac.uk/staff/profile/dr-shirin-hirsch"],
  ["Photojournalism and the Moss Side Riots of 1981", "work", "Books", "https://mmu.ac.uk/staff/profile/dr-shirin-hirsch"],
  ["SussedBlackWoman", "media", "Picture Archive", "https://en.wikipedia.org/wiki/SuAndi"],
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
    for (const [label, type, category, source] of E) {
      const r = await client.query(
        `insert into entities (slug, label, type, category, community, content_location, source, origin_tag, contributor_id, status)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'published')
         on conflict (slug) do nothing returning id`,
        [slug(label), label, type, category, COMMUNITY, type === "place" ? label : "Moss Side, Manchester", source, ORIGIN, CONTRIB],
      );
      if (r.rowCount) ents++;
    }
    for (const [a, rel, b] of L) {
      const r = await client.query(
        `insert into edges (src, dst, rel) select e1.id, e2.id, $3 from entities e1, entities e2
         where e1.slug = $1 and e2.slug = $2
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
