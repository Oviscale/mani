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
          <a href="#graph-main">Explore</a>
          <a href="#contribute">Contribute</a>
        </nav>
      </header>

      <main id="graph-main" className="oa-main">
        <p className="sr-only">An open, public knowledge graph of Greater Manchester, run by the Manchester AI Guild, delivered by Oviscale.</p>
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
