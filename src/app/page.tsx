import { headers } from "next/headers";
import NodeAscentGraph from "./_components/NodeAscentGraph";
import ContributePanel from "./_components/ContributePanel";
import LandingHero, { type FeaturedCard } from "./_components/LandingHero";
import { fetchGraph } from "@/lib/db/graph-repo";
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
  let graph: { nodes: Awaited<ReturnType<typeof fetchGraph>>["nodes"]; edges: Awaited<ReturnType<typeof fetchGraph>>["edges"] };
  try {
    graph = await fetchGraph(5000);
  } catch {
    graph = { nodes: [], edges: [] };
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
      <a className="oa-skip-link" href="#graph-main">Skip to graph content</a>
      <header className="oa-brand" aria-label="Manchester Mark Two">
        <svg className="oa-logo" viewBox="0 0 64 64" aria-hidden="true">
          <g fill="#E6EAF0">
            <circle cx="32" cy="10" r="3.4" /><circle cx="44.93" cy="49.8" r="3.4" /><circle cx="32" cy="54" r="3.4" />
            <circle cx="19.07" cy="49.8" r="3.4" /><circle cx="11.08" cy="38.8" r="3.4" /><circle cx="11.08" cy="25.2" r="3.4" />
            <circle cx="19.07" cy="14.2" r="3.4" /><circle cx="32" cy="32" r="3" />
          </g>
          <path d="M43 12.95 A22 22 0 0 1 51.05 43" fill="none" stroke="#22D3AA" strokeWidth="10" strokeLinecap="round" />
          <circle cx="51.05" cy="43" r="6.2" fill="#22D3AA" />
        </svg>
        <span className="oa-wm"><b>O</b>viscale</span>
        <span className="oa-sub">Manchester · an open knowledge graph</span>
        <nav className="oa-nav" aria-label="Primary navigation">
          <a href="#landing">About</a>
          <a href="#graph-main">Explore</a>
          <a href="#contribute">Contribute</a>
          <a href="/profile">Profile</a>
        </nav>
      </header>

      <LandingHero nodeCount={graph.nodes.length} edgeCount={graph.edges.length} citedCount={cited} imageCount={images} featured={featured} />

      <main id="graph-main" className="oa-screen">
        <p className="sr-only">An open, public knowledge graph of Greater Manchester, an Oviscale project.</p>
        <section aria-label="Graph exploration" className="oa-graph-region">
          <NodeAscentGraph nodes={graph.nodes} edges={graph.edges} />
        </section>
        <section id="contribute" aria-label="Contribution">
          <ContributePanel />
        </section>
      </main>

      <footer className="oa-foot">
        {graph.nodes.length.toLocaleString("en-GB")} things · {graph.edges.length.toLocaleString("en-GB")} links · data <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a> · MM2-BY: Manchester Mark Two
      </footer>
    </div>
  );
}
