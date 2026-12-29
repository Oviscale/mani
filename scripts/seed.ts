// Seeds a real Manchester knowledge graph: clustered communities + typed edges.
// Idempotent. Usage: node --env-file=.env.local scripts/seed.ts
import { Pool } from "@neondatabase/serverless";

type Member = [label: string, type: string, rel: string];
type Hub = { slug: string; label: string; type: string; category: string; community?: string; members?: Member[] };

const HUBS: Hub[] = [
  { slug: "manchester", label: "Manchester", type: "place", category: "Why You Love Manchester" },
  { slug: "salford", label: "Salford", type: "place", category: "Why You Love Manchester" },
  { slug: "university-of-manchester", label: "University of Manchester", type: "org", category: "Academia", members: [
    ["Alan Turing", "person", "worked at"], ["The Baby", "work", "built at"], ["Manchester Mark 1", "work", "built at"],
    ["Ferranti Mark 1", "work", "from"], ["Tom Kilburn", "person", "worked at"], ["Freddie Williams", "person", "worked at"],
    ["Ernest Rutherford", "person", "worked at"]] },
  { slug: "factory-records", label: "Factory Records", type: "org", category: "Music", members: [
    ["Joy Division", "music", "signed to"], ["New Order", "music", "signed to"], ["The Haçienda", "event", "owned by"],
    ["Tony Wilson", "person", "founded"], ["Peter Saville", "person", "designed for"], ["Durutti Column", "music", "signed to"]] },
  { slug: "manchester-city", label: "Manchester City", type: "event", category: "Football", members: [
    ["Maine Road", "place", "played at"], ["Etihad Stadium", "place", "plays at"], ["Colin Bell", "person", "played for"],
    ["Mike Summerbee", "person", "played for"]] },
  { slug: "manchester-united", label: "Manchester United", type: "event", category: "Football", members: [
    ["Old Trafford", "place", "plays at"], ["George Best", "person", "played for"], ["Bobby Charlton", "person", "played for"],
    ["Matt Busby", "person", "managed"]] },
  { slug: "the-co-operative", label: "The Co-operative", type: "org", category: "Businesses", members: [
    ["Rochdale Pioneers", "person", "founded by"], ["CIS Tower", "place", "built"], ["Toad Lane", "place", "opened at"]] },
  { slug: "madchester", label: "Madchester", type: "music", category: "Music", members: [
    ["Oasis", "music", "part of"], ["The Stone Roses", "music", "part of"], ["The Smiths", "music", "from"],
    ["Happy Mondays", "music", "part of"], ["Morrissey", "person", "of"], ["Ian Brown", "person", "of"]] },
  { slug: "suffragettes", label: "Suffragettes", type: "event", category: "Political & Community Leaders", members: [
    ["Emmeline Pankhurst", "person", "led by"], ["Christabel Pankhurst", "person", "of"], ["Pankhurst Centre", "place", "at"]] },
  { slug: "art-and-letters", label: "Art & letters", type: "work", category: "Art", members: [
    ["L. S. Lowry", "person", "of"], ["Anthony Burgess", "person", "of"], ["Elizabeth Gaskell", "person", "of"],
    ["The Whitworth", "place", "held at"], ["A Clockwork Orange", "work", "written by"]] },
  { slug: "engineering", label: "Engineering", type: "work", category: "Engineering", members: [
    ["Bridgewater Canal", "place", "of"], ["Quarry Bank Mill", "place", "of"], ["Rolls-Royce", "org", "of"],
    ["Cottonopolis", "event", "of"], ["Ancoats mills", "place", "of"]] },
  { slug: "mancunian-words", label: "Mancunian words", type: "work", category: "Words & Phrases", members: [
    ["Mither", "work", "of"], ["Scran", "work", "of"], ["Dead good", "work", "of"], ["Owt", "work", "of"], ["Nowt", "work", "of"], ["Mardy", "work", "of"]] },
  { slug: "picture-archive", label: "Picture archive", type: "media", category: "Picture Archive",
    members: Array.from({ length: 16 }, (_, i): Member => [`Photograph No. ${1001 + i}`, "media", "in"]) },
];

const LINKS: [string, string, string][] = [
  ["university-of-manchester", "manchester", "in"], ["factory-records", "manchester", "in"],
  ["manchester-city", "manchester", "of"], ["manchester-united", "manchester", "of"],
  ["the-co-operative", "salford", "founded near"], ["madchester", "manchester", "from"], ["madchester", "salford", "from"],
  ["suffragettes", "manchester", "in"], ["art-and-letters", "manchester", "of"], ["art-and-letters", "salford", "of"],
  ["engineering", "manchester", "of"], ["engineering", "salford", "of"], ["mancunian-words", "manchester", "of"],
  ["picture-archive", "manchester", "of"], ["salford", "manchester", "beside"], ["factory-records", "madchester", "defined"],
  ["manchester-city", "manchester-united", "rival of"], ["university-of-manchester", "engineering", "grew from"],
];

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}
function catFor(hub: Hub, type: string): string {
  if (type === "music") return "Music";
  if (type === "media") return "Picture Archive";
  return hub.category;
}

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED;
  if (!url) { console.error(JSON.stringify({ level: "error", msg: "DATABASE_URL_UNPOOLED is not set" })); process.exit(1); }
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  let ents = 0, edges = 0;
  try {
    await client.query(
      "insert into contributors (id, display_name) values ('mani:contrib/seed', 'Manchester seed') on conflict (id) do nothing",
    );
    const addEntity = async (s: string, label: string, type: string, category: string, community: string) => {
      const r = await client.query(
        `insert into entities (slug, label, type, category, community, content_location, origin_tag, contributor_id, status)
         values ($1,$2,$3,$4,$5,$6,'seed-2026-11-06','mani:contrib/seed','published')
         on conflict (slug) where superseded_at is null do nothing returning id`,
        [s, label, type, category, community, type === "place" ? label : "Manchester"],
      );
      if (r.rowCount) ents++;
    };
    const addEdge = async (a: string, b: string, rel: string) => {
      const r = await client.query(
        `insert into edges (src, dst, rel) select e1.id, e2.id, $3 from entities e1, entities e2
         where e1.slug = $1 and e2.slug = $2
           -- CURRENT versions only. Without this, once any slug has a closed
           -- version the join matches both rows, crosses them, and seeds edges
           -- against history that the graph reader then silently drops.
           and e1.superseded_at is null and e2.superseded_at is null
           and not exists (select 1 from edges x where x.src = e1.id and x.dst = e2.id and x.rel = $3)`,
        [a, b, rel],
      );
      if (r.rowCount) edges++;
    };

    for (const hub of HUBS) {
      await addEntity(hub.slug, hub.label, hub.type, hub.category, hub.slug);
    }
    for (const hub of HUBS) {
      for (const [label, type, rel] of hub.members ?? []) {
        const s = slug(label);
        await addEntity(s, label, type, catFor(hub, type), hub.slug);
        await addEdge(hub.slug, s, rel);
      }
    }
    for (const [a, b, rel] of LINKS) await addEdge(a, b, rel);

    console.log(JSON.stringify({ level: "info", msg: "seed complete", entitiesInserted: ents, edgesInserted: edges }));
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e: unknown) => {
  console.error(JSON.stringify({ level: "error", msg: "seed failed", error: e instanceof Error ? e.message : String(e) }));
  process.exit(1);
});
