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

  // Neighbour map for the accessible / crawlable text alternative to the canvas.
  const neigh = new Map<number, string[]>();
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  for (const e of graph.edges) {
    const s = byId.get(e.src);
    const d = byId.get(e.dst);
    if (s && d) {
      (neigh.get(e.src) ?? neigh.set(e.src, []).get(e.src)!).push(`${e.rel} ${d.label}`);
    }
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
    <main className="oa-stage">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(ld) }} />

      <NodeAscentGraph nodes={graph.nodes} edges={graph.edges} />
      <ContributePanel />

      <header className="oa-brand">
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
      </header>

      <footer className="oa-foot">
        {graph.nodes.length.toLocaleString("en-GB")} things · {graph.edges.length.toLocaleString("en-GB")} links · data CC BY-SA 4.0
      </footer>

      {/* Accessible, crawlable text alternative to the canvas graph. */}
      <section className="sr-only">
        <h1>Manchester, as one knowledge graph</h1>
        <p>An open, public knowledge graph of Greater Manchester, run by the Manchester AI Guild, delivered by Oviscale.</p>
        <ul>
          {graph.nodes.map((n) => (
            <li key={n.id}>
              <strong>{n.label}</strong> — {n.type}, {n.category}.
              {(neigh.get(n.id) ?? []).length > 0 && <> Connections: {(neigh.get(n.id) ?? []).join("; ")}.</>}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
