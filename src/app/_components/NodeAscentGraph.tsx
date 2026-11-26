"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Graph from "graphology";
import type Sigma from "sigma";
import { typeColor, isHub } from "@/lib/graph/layout";

export type GNode = {
  id: number;
  slug: string;
  label: string;
  type: string;
  category: string;
  community: string | null;
  contentLocation: string | null;
  temporalFrom: number | null;
  source: string | null;
  contributorId: string | null;
  recordedAt: string;
  degree: number;
};
export type GEdge = { src: number; dst: number; rel: string; confidence: number };

type GraphView = "atlas" | "constellation" | "living-map";

function safeSource(value: string | null): URL | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

function hashNumber(value: number): number {
  const x = Math.sin(value * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

function layoutNodes(nodes: GNode[], view: GraphView): Map<number, { x: number; y: number }> {
  const result = new Map<number, { x: number; y: number }>();
  const groups = Array.from(new Set(nodes.map((node) => node.community ?? node.category))).sort();
  const groupIndex = new Map(groups.map((group, index) => [group, index]));
  const groupCount = Math.max(groups.length, 1);
  nodes.forEach((node, index) => {
    const group = node.community ?? node.category;
    const groupNumber = groupIndex.get(group) ?? 0;
    const inGroup = nodes.slice(0, index).filter((candidate) => (candidate.community ?? candidate.category) === group).length;
    const angle = hashNumber(node.id) * Math.PI * 2;
    if (view === "atlas") {
      const clusterAngle = (groupNumber / groupCount) * Math.PI * 2;
      const radius = 130 + Math.sqrt(inGroup + 1) * 52;
      result.set(node.id, { x: Math.cos(clusterAngle) * 360 + Math.cos(angle) * radius, y: Math.sin(clusterAngle) * 260 + Math.sin(angle) * radius });
    } else if (view === "constellation") {
      const orbit = 220 + (groupNumber % 4) * 150;
      const phase = (inGroup / Math.max(nodes.length, 1)) * Math.PI * 2;
      result.set(node.id, { x: Math.cos(phase + groupNumber) * orbit, y: Math.sin(phase + groupNumber) * orbit });
    } else {
      const year = node.temporalFrom ?? 1900 + Math.round(hashNumber(node.id) * 126);
      result.set(node.id, { x: groupNumber * 250 - groupCount * 125, y: (year - 1960) * 3 + (inGroup % 7) * 38 });
    }
  });
  return result;
}

function killRenderer(renderer: Sigma | null): void {
  try {
    renderer?.kill();
  } catch {
    // Sigma can already be disposed when a control changes during async startup.
  }
}

export default function NodeAscentGraph({ nodes, edges }: { nodes: GNode[]; edges: GEdge[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<Sigma | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [labelMode, setLabelMode] = useState<"hover" | "always">("hover");
  const [viewMode, setViewMode] = useState<"graph" | "list">("graph");
  const [graphView, setGraphView] = useState<GraphView>("atlas");
  const [query, setQuery] = useState("");
  const [motionEnabled, setMotionEnabled] = useState(true);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotionPreference = () => setMotionEnabled(!mediaQuery.matches);
    syncMotionPreference();
    mediaQuery.addEventListener("change", syncMotionPreference);
    return () => mediaQuery.removeEventListener("change", syncMotionPreference);
  }, []);

  const visibleNodes = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return normalized.length < 2 ? nodes : nodes.filter((node) => node.label.toLowerCase().includes(normalized) || node.type.includes(normalized) || node.category.toLowerCase().includes(normalized));
  }, [nodes, query]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    killRenderer(rendererRef.current);
    let cancelled = false;
    let renderer: Sigma | null = null;
    void import("sigma").then(({ default: SigmaRenderer }) => {
      if (cancelled) return;
      try {
        const graph = new Graph({ type: "directed", multi: true, allowSelfLoops: false });
        const positions = layoutNodes(visibleNodes, graphView);
        const maxDegree = Math.max(...visibleNodes.map((node) => node.degree), 1);
        visibleNodes.forEach((node) => {
          const position = positions.get(node.id) ?? { x: 0, y: 0 };
          graph.addNode(String(node.id), { x: position.x, y: position.y, size: isHub(node.degree, maxDegree) ? 10 + node.degree * 0.3 : Math.max(4, 4 + node.degree * 0.6), color: typeColor(node.type), label: node.label });
        });
        const ids = new Set(visibleNodes.map((node) => node.id));
        edges.forEach((edge, index) => {
          if (ids.has(edge.src) && ids.has(edge.dst) && graph.hasNode(String(edge.src)) && graph.hasNode(String(edge.dst))) {
            graph.addEdgeWithKey(`${edge.src}-${edge.dst}-${index}`, String(edge.src), String(edge.dst), { label: edge.rel, size: 1, color: "rgba(230,234,240,0.18)" });
          }
        });
        renderer = new SigmaRenderer(graph, container, { renderLabels: labelMode === "always", labelFont: "Hanken Grotesk, sans-serif", labelColor: { color: "#E6EAF0" }, defaultNodeColor: "#22D3AA", defaultEdgeColor: "rgba(230,234,240,0.18)", allowInvalidContainer: false });
        renderer.on("clickNode", ({ node }) => setSelected(Number(node)));
        renderer.on("clickStage", () => setSelected(null));
        rendererRef.current = renderer;
      } catch {
        // Keep the accessible graph/list controls usable if WebGL is unavailable.
      }
    }).catch(() => {
      // Keep the accessible graph/list controls usable if Sigma cannot load.
    });
    return () => {
      cancelled = true;
      killRenderer(renderer);
      if (rendererRef.current === renderer) rendererRef.current = null;
    };
  // Graph mode is a presentation state; Sigma is kept stable so switching tabs cannot dispose the client surface.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edges, labelMode, visibleNodes]);

  const selectedNode = selected == null ? null : nodes.find((node) => node.id === selected) ?? null;
  const relations = selectedNode == null ? [] : edges.filter((edge) => edge.src === selectedNode.id || edge.dst === selectedNode.id).slice(0, 10).map((edge) => {
    const other = nodes.find((node) => node.id === (edge.src === selectedNode.id ? edge.dst : edge.src));
    return { rel: edge.rel, label: other?.label ?? "", slug: other?.slug ?? "" };
  });
  const sourceUrl = safeSource(selectedNode?.source ?? null);
  const listId = "graph-accessible-list";

  return (
    <div ref={containerRef} data-graph-view={graphView} data-renderer="sigma-graphology" className={`oa-graph-layer oa-graph-layer--${graphView}`}>
      <div className="oa-controls">
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search the graph" aria-label="Search the graph" aria-controls={listId} className="oa-search" />
        <p className="oa-result-count" role="status" aria-live="polite">{visibleNodes.length.toLocaleString("en-GB")} result{visibleNodes.length === 1 ? "" : "s"}</p>
        <div className="oa-toggle" role="group" aria-label="Graph or list view"><button type="button" aria-pressed={viewMode === "graph"} onClick={() => setViewMode("graph")}>Graph</button><button type="button" aria-pressed={viewMode === "list"} onClick={() => setViewMode("list")}>List</button></div>
        <div className="oa-toggle" role="group" aria-label="Graph presentation"><button type="button" aria-pressed={graphView === "atlas"} onClick={() => setGraphView("atlas")}>Atlas</button><button type="button" aria-pressed={graphView === "constellation"} onClick={() => setGraphView("constellation")}>Constellation</button><button type="button" aria-pressed={graphView === "living-map"} onClick={() => setGraphView("living-map")}>Living Map</button></div>
        <div className="oa-toggle" role="group" aria-label="Relationship labels"><button type="button" aria-pressed={labelMode === "hover"} onClick={() => setLabelMode("hover")}>Labels on hover</button><button type="button" aria-pressed={labelMode === "always"} onClick={() => setLabelMode("always")}>Always</button></div>
        <button className="oa-motion" type="button" aria-pressed={!motionEnabled} onClick={() => setMotionEnabled((enabled) => !enabled)}>Motion {motionEnabled ? "on" : "off"}</button>
      </div>
      <section id={listId} className={viewMode === "list" ? "oa-list-view" : "oa-list-view oa-list-view--alternative"} aria-label="Manchester knowledge graph list">
        <h1 id="graph-list-heading">Manchester, as one knowledge graph</h1><h2>Graph results</h2><p className="oa-list-intro">Use the list to browse every result with a keyboard or screen reader. Select a result to inspect its connections.</p>
        <ul>{visibleNodes.map((node) => <li key={node.id}><button type="button" className="oa-node-button" onClick={() => setSelected(node.id)}><strong>{node.label}</strong><span>{node.type}, {node.category}.</span></button></li>)}</ul>
      </section>
      {selectedNode && <aside className="oa-panel" aria-labelledby="selected-node-heading" aria-live="polite">
        <div className={`oa-t oa-t--${selectedNode.type}`}>{selectedNode.type} · {selectedNode.category}</div><h2 id="selected-node-heading">{selectedNode.label}</h2><p className="oa-panel-meta">{selectedNode.contentLocation ?? "Greater Manchester"}</p>
        <div className="oa-panel-actions"><a href={`/node/${encodeURIComponent(selectedNode.slug)}`}>Open entry</a>{sourceUrl ? <a href={sourceUrl.href} target="_blank" rel="noreferrer">Source</a> : <span className="oa-missing">Evidence unavailable</span>}</div>
        <ul>{relations.map((relation, index) => <li key={`${relation.slug}-${relation.rel}-${index}`}><span className="oa-rel">{relation.rel}</span>{relation.slug ? <a href={`/node/${encodeURIComponent(relation.slug)}`}>{relation.label}</a> : relation.label}</li>)}</ul>
        <button type="button" className="oa-close" onClick={() => setSelected(null)} aria-label="Close selected node">×</button>
      </aside>}
    </div>
  );
}
