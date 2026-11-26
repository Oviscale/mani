import NodeAscentGraph from "./_components/NodeAscentGraph";
import ContributePanel from "./_components/ContributePanel";
import { fetchGraph } from "@/lib/db/graph-repo";
import { jsonLdScript } from "@/lib/graph/jsonld";

export const dynamic = "force-dynamic";

export default async function Home() {
  let graph: { nodes: Awaited<ReturnType<typeof fetchGraph>>["nodes"]; edges: Awaited<ReturnType<typeof fetchGraph>>["edges"] };
  try {
    graph = await fetchGraph(5000);
  } catch {
    graph = { nodes: [], edges: [] };
  }

  const ld = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: "Manchester — an open knowledge graph",
    description: "An open, public knowledge graph of Greater Manchester: places, people, makers and moments, connected.",
    license: "https://creativecommons.org/licenses/by-sa/4.0/",
    creator: { "@type": "Organization", name: "Manchester AI Guild" },
    publisher: { "@type": "Organization", name: "Oviscale" },
    keywords: "Manchester, knowledge graph, history, open data",
  };

  return (
    <div className="oa-stage">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(ld) }} />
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

      <main id="graph-main" className="oa-main">
        <section id="landing" className="oa-landing" aria-labelledby="landing-heading">
          <div className="oa-landing-copy">
            <p className="oa-kicker">The deep Manchester knowledge graph</p>
            <h1 id="landing-heading">Find the people, places and ideas that make Greater Manchester.</h1>
            <p className="oa-landing-lede">Mani is an open, evidence-led archive of the city and its communities. Explore the connections, follow the sources, and help preserve what matters.</p>
            <div className="oa-landing-actions"><a className="oa-button oa-button--primary" href="#graph-main">Explore the graph</a><a className="oa-button" href="#contribute">Add to the archive</a></div>
            <dl className="oa-trust-stats"><div><dt>{graph.nodes.length.toLocaleString("en-GB")}</dt><dd>published things</dd></div><div><dt>{graph.edges.length.toLocaleString("en-GB")}</dt><dd>known connections</dd></div><div><dt>CC BY-SA</dt><dd>open data</dd></div></dl>
          </div>
          <div className="oa-landing-card"><p className="oa-card-label">Archive principle</p><p className="oa-card-quote">“Provenance beats polish.”</p><p>Every entry keeps its source, its history, and a path back to the wider graph.</p><a href="/llms.txt">Read the data and licence notes →</a></div>
        </section>
        <section className="oa-graph-region" aria-label="Graph exploration">
        <p className="sr-only">An open, public knowledge graph of Greater Manchester, run by the Manchester AI Guild, delivered by Oviscale.</p>
          <div className="oa-section-heading"><p className="oa-kicker">Explore the archive</p><h2>Explore the connected archive</h2><p>Search a connected archive, switch perspectives, and open any node for its evidence.</p></div>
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
