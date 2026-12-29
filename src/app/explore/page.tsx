import type { Metadata } from "next";
import { headers } from "next/headers";
import NodeAscentGraph from "../_components/NodeAscentGraph";
import { fetchGraph } from "@/lib/db/graph-repo";
import { jsonLdScript } from "@/lib/graph/jsonld";
import { routeMetadata } from "@/lib/site";

/**
 * The graph, on its own route.
 *
 * It previously lived on `/`, which meant every first-time visitor downloaded
 * sigma and graphology before reading a sentence, while `/explore` — the
 * destination the navigation and the primary call to action pointed at —
 * returned 404 in production.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = routeMetadata({
  path: "/explore",
  title: "Explore the graph",
  description: "Explore Greater Manchester as a connected graph of people, places, makers and moments.",
});

export default async function Explore() {
  let graph: Awaited<ReturnType<typeof fetchGraph>>;
  try {
    graph = await fetchGraph();
  } catch {
    graph = { nodes: [], edges: [], truncated: false };
  }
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
    <div className="oa-screen">
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: jsonLdScript(ld) }} />
      <h1 className="sr-only">Explore the Manchester knowledge graph</h1>
      <p className="sr-only">An open, public knowledge graph of Greater Manchester, an Oviscale project.</p>
      <section aria-label="Graph exploration" className="oa-graph-region">
        <NodeAscentGraph nodes={graph.nodes} edges={graph.edges} />
      </section>
    </div>
  );
}
