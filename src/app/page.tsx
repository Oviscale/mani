import { headers } from "next/headers";
import LandingHero, { type FeaturedCard } from "./_components/LandingHero";
import { query } from "@/lib/db/client";
import { jsonLdScript } from "@/lib/graph/jsonld";

export const dynamic = "force-dynamic";

// A curated, iconic set for the landing cards — varied across categories and all
// image-bearing. If any is not yet hydrated, the hero simply shows fewer cards.
const FEATURED_SLUGS = [
  "manchester", "alan-turing", "the-stone-roses", "suffragettes",
  "marcus-rashford", "oasis", "abigail-irozuru", "kath-locke-centre",
];

async function fetchLanding(): Promise<{ featured: FeaturedCard[]; cited: number; images: number }> {
  try {
    // Featured cards may include entries with no reviewed image: the hero renders
    // those as a palette tile (no fabricated photo), so do not require media here.
    const featured = await query<FeaturedCard>(
      `select slug, label, category,
              case when media_state = 'approved' then media_url else null end as media_url,
              media_alt
         from entities
         where slug = any($1::text[]) and superseded_at is null and status = 'published'`,
      [FEATURED_SLUGS],
    );
    // Preserve the curated order.
    const bySlug = new Map(featured.map((f) => [f.slug, f]));
    const ordered = FEATURED_SLUGS.map((s) => bySlug.get(s)).filter((f): f is FeaturedCard => Boolean(f));
    const counts = await query<{ cited: number; images: number }>(
      `select count(*) filter (where hydrated_at is not null)::int as cited,
              count(*) filter (where media_state = 'approved' and media_url is not null)::int as images
         from entities where superseded_at is null and status = 'published'`,
    );
    return { featured: ordered, cited: counts[0]?.cited ?? 0, images: counts[0]?.images ?? 0 };
  } catch {
    return { featured: [], cited: 0, images: 0 };
  }
}

export default async function Home() {
  // Counts only. The homepage used to call fetchGraph(5000) and ship sigma to
  // every visitor so it could read two array lengths; the graph itself now
  // lives on /explore.
  let graph = { nodes: 0, edges: 0 };
  try {
    const totals = await query<{ nodes: number; edges: number }>(
      `select (select count(*) from entities where superseded_at is null and status = 'published')::int as nodes,
              (select count(*) from edges e
                 join entities a on a.id = e.src and a.superseded_at is null and a.status = 'published'
                 join entities b on b.id = e.dst and b.superseded_at is null and b.status = 'published'
               where e.superseded_at is null)::int as edges`,
    );
    graph = { nodes: totals[0]?.nodes ?? 0, edges: totals[0]?.edges ?? 0 };
  } catch {
    graph = { nodes: 0, edges: 0 };
  }
  const { featured, cited, images } = await fetchLanding();
  // The strict nonce-based CSP (script-src 'nonce-…' 'strict-dynamic', no
  // 'unsafe-inline') blocks any <script> without the per-request nonce, so this
  // JSON-LD block must carry it or crawlers lose the Dataset structured data.
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  const ld = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: "Manchester: an open knowledge graph",
    description: "An open, public knowledge graph of Greater Manchester: places, people, makers and moments, connected.",
    license: "https://creativecommons.org/licenses/by-sa/4.0/",
    creator: { "@type": "Organization", name: "Oviscale" },
    publisher: { "@type": "Organization", name: "Oviscale" },
    keywords: "Manchester, knowledge graph, history, open data",
  };

  return (
    <div className="oa-stage">
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: jsonLdScript(ld) }} />
      <LandingHero nodeCount={graph.nodes} edgeCount={graph.edges} citedCount={cited} imageCount={images} featured={featured} />
    </div>
  );
}
