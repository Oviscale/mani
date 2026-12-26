"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Graph from "graphology";
import type Sigma from "sigma";
import { isHub, timelinePlacement, timelineSummary } from "@/lib/graph/layout";
import { CATEGORY_SLOTS, categorySlot } from "@/lib/graph/palette";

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
  evidenced: boolean;
  sourceUrl: string | null;
};
export type GEdge = { src: number; dst: number; rel: string; confidence: number };

type GraphView = "atlas" | "constellation" | "timeline";
type EvidenceState = "evidenced" | "unverified";
type GraphTokens = { bg: string; seed: string; halo: string; edge: string; edgeDirect: string };

const RELATED_LIMIT = 12;
const SEED_DECORATION_KEYS = ["seed-halo", "seed-ring", "seed-gap"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const FALLBACK_TOKENS: GraphTokens = { bg: "#0b1017", seed: "#22D3AA", halo: "rgba(34,211,170,0.14)", edge: "#3a4964", edgeDirect: "#3ee3bd" };
const MODE_NOTES: Record<GraphView, string> = {
  atlas: "Atlas: clusters by community",
  constellation: "Constellation: orbits by community",
  timeline: "Timeline: ordered by recorded date",
};

function safeSource(value: string | null): URL | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null; // reject embedded credentials
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/** Evidence state from the payload: evidenced if a cited source OR a reference link exists. */
function evidenceState(node: GNode): EvidenceState {
  return node.evidenced ? "evidenced" : "unverified";
}

function hashNumber(value: number): number {
  const x = Math.sin(value * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

function capitalise(value: string): string {
  return value.length === 0 ? value : value.charAt(0).toUpperCase() + value.slice(1);
}

/** Timezone-independent date so server and client render the same text. */
function formatRecorded(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()] ?? ""} ${date.getUTCFullYear()}`;
}

function parseHex(value: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value.trim());
  if (!match) return null;
  return [parseInt(match[1] ?? "0", 16), parseInt(match[2] ?? "0", 16), parseInt(match[3] ?? "0", 16)];
}

/** Opaque mix of a colour toward the canvas background (age encoding: older entries are paler). */
function mixHex(color: string, background: string, strength: number): string {
  const a = parseHex(color);
  const b = parseHex(background);
  if (!a || !b) return color;
  const channel = (index: 0 | 1 | 2) => Math.round(b[index] + (a[index] - b[index]) * strength).toString(16).padStart(2, "0");
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

function readToken(style: CSSStyleDeclaration, name: string, fallback: string): string {
  const value = style.getPropertyValue(name).trim();
  return value.length > 0 ? value : fallback;
}

function layoutNodes(nodes: GNode[], view: GraphView): Map<number, { x: number; y: number }> {
  const result = new Map<number, { x: number; y: number }>();
  const groups = Array.from(new Set(nodes.map((node) => node.community ?? node.category))).sort();
  const groupIndex = new Map(groups.map((group, index) => [group, index]));
  const groupCount = Math.max(groups.length, 1);
  const groupSizes = new Map<string, number>();
  for (const node of nodes) {
    const g = node.community ?? node.category;
    groupSizes.set(g, (groupSizes.get(g) ?? 0) + 1);
  }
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
      // Each group gets its own orbit radius; nodes spread evenly around it with a
      // small per-node radial jitter, so categories form distinct, non-overlapping rings.
      const groupSize = groupSizes.get(group) ?? 1;
      const orbit = 170 + groupNumber * 78 + hashNumber(node.id) * 46;
      const a = (inGroup / groupSize) * Math.PI * 2 + groupNumber * 0.55;
      result.set(node.id, { x: Math.cos(a) * orbit, y: Math.sin(a) * orbit });
    } else {
      const placed = timelinePlacement({ id: node.id, temporalFrom: node.temporalFrom, groupNumber, groupCount, inGroup });
      result.set(node.id, { x: placed.x, y: placed.y });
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

/**
 * Draws the mint seed ring as three plain discs stacked under the selected node
 * (halo, ring, background-coloured gap). Sigma's stock node program has no border,
 * so this keeps the ring inside the existing renderer with no extra dependency.
 */
function decorateSeed(graph: Graph, selectedId: number | null, tokens: GraphTokens): void {
  for (const key of SEED_DECORATION_KEYS) {
    if (graph.hasNode(key)) graph.dropNode(key);
  }
  if (selectedId == null) return;
  const key = String(selectedId);
  if (!graph.hasNode(key)) return;
  const x = Number(graph.getNodeAttribute(key, "x"));
  const y = Number(graph.getNodeAttribute(key, "y"));
  const size = Number(graph.getNodeAttribute(key, "size"));
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(size)) return;
  graph.addNode("seed-halo", { x, y, size: size + 11, color: tokens.halo, label: null, zIndex: 1 });
  graph.addNode("seed-ring", { x, y, size: size + 5.5, color: tokens.seed, label: null, zIndex: 2 });
  graph.addNode("seed-gap", { x, y, size: size + 2.5, color: tokens.bg, label: null, zIndex: 3 });
}

/**
 * Draws node labels with a dark rounded background pill so the text stays legible
 * over coloured nodes and edges (the stock sigma label renderer draws bare text,
 * which was unreadable on the selected node and in "always" mode).
 */
function drawNodeLabelWithBackground(
  context: CanvasRenderingContext2D,
  data: { x: number; y: number; size: number; label: string | null },
  settings: { labelSize: number; labelFont: string; labelWeight: string; labelColor: { color?: string } },
): void {
  if (!data.label) return;
  const size = settings.labelSize;
  context.font = `${settings.labelWeight} ${size}px ${settings.labelFont}`;
  const width = context.measureText(data.label).width;
  const x = Math.round(data.x + data.size + 4);
  const y = Math.round(data.y + size / 3);
  const padX = 6;
  const padY = 3;
  const bx = x - padX;
  const by = y - size - padY + 3;
  const bw = width + padX * 2;
  const bh = size + padY * 2;
  context.beginPath();
  if (typeof context.roundRect === "function") context.roundRect(bx, by, bw, bh, 5);
  else context.rect(bx, by, bw, bh);
  // Solid pill + light border so the label reads over nodes AND edges, not just
  // over empty canvas (the near-transparent fill struck through on hover).
  context.fillStyle = "#162033";
  context.fill();
  context.lineWidth = 1;
  context.strokeStyle = "#2f4a55";
  context.stroke();
  context.fillStyle = settings.labelColor?.color ?? "#e7edf0";
  context.fillText(data.label, x, y);
}

function EvidenceChip({ state }: { state: EvidenceState }) {
  return <span className={`gw-chip gw-chip--${state}`}>{state === "evidenced" ? "Evidenced" : "Unverified"}</span>;
}

function CategoryDot({ category }: { category: string }) {
  return <i className={`gw-cat-dot gw-cat-${categorySlot(category)}`} aria-hidden="true" />;
}

export default function NodeAscentGraph({ nodes, edges }: { nodes: GNode[]; edges: GEdge[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<Sigma | null>(null);
  const graphRef = useRef<Graph | null>(null);
  const tokensRef = useRef<GraphTokens>(FALLBACK_TOKENS);
  const firstRelatedRef = useRef<HTMLButtonElement>(null);
  const entryHeadingRef = useRef<HTMLHeadingElement>(null);
  const userSelectedRef = useRef(false);
  const [selected, setSelected] = useState<number | null>(() => {
    // Open on the most connected entry so the workspace is never an empty shell.
    let best: GNode | null = null;
    for (const node of nodes) {
      if (best === null || node.degree > best.degree) best = node;
    }
    return best ? best.id : null;
  });
  const selectedRef = useRef<number | null>(selected);
  const [labelMode, setLabelMode] = useState<"hover" | "always">("hover");
  const [viewMode, setViewMode] = useState<"graph" | "list">("graph");
  const [graphView, setGraphView] = useState<GraphView>("atlas");
  const [query, setQuery] = useState("");
  const [motionEnabled, setMotionEnabled] = useState(true);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [askNotice, setAskNotice] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotionPreference = () => setMotionEnabled(!mediaQuery.matches);
    syncMotionPreference();
    mediaQuery.addEventListener("change", syncMotionPreference);
    return () => mediaQuery.removeEventListener("change", syncMotionPreference);
  }, []);

  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);

  const visibleNodes = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return normalized.length < 2 ? nodes : nodes.filter((node) => node.label.toLowerCase().includes(normalized) || node.type.toLowerCase().includes(normalized) || node.category.toLowerCase().includes(normalized));
  }, [nodes, query]);

  const visibleEdgeCount = useMemo(() => {
    const ids = new Set(visibleNodes.map((node) => node.id));
    let count = 0;
    for (const edge of edges) {
      if (ids.has(edge.src) && ids.has(edge.dst)) count += 1;
    }
    return count;
  }, [edges, visibleNodes]);

  const legendCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const node of visibleNodes) counts.set(node.category, (counts.get(node.category) ?? 0) + 1);
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([category]) => category);
  }, [visibleNodes]);

  // What the legend is allowed to claim. Read from the visible entries, never
  // assumed: the live graph currently returns no date at all, so the legend has
  // to say that rather than imply a span.
  const timeSpan = useMemo(() => timelineSummary(visibleNodes), [visibleNodes]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    killRenderer(rendererRef.current);
    let cancelled = false;
    let renderer: Sigma | null = null;
    let graph: Graph | null = null;
    void import("sigma").then(({ default: SigmaRenderer }) => {
      if (cancelled) return;
      try {
        const style = getComputedStyle(container);
        const tokens: GraphTokens = {
          bg: readToken(style, "--bg", FALLBACK_TOKENS.bg),
          seed: readToken(style, "--seed", FALLBACK_TOKENS.seed),
          halo: FALLBACK_TOKENS.halo,
          edge: readToken(style, "--edge", FALLBACK_TOKENS.edge),
          edgeDirect: readToken(style, "--edge-direct", FALLBACK_TOKENS.edgeDirect),
        };
        const ink = readToken(style, "--ink", "#e7edf0");
        const palette = Array.from({ length: CATEGORY_SLOTS }, (_, slot) => readToken(style, `--cat-${slot}`, "#8c9bb0"));
        const labelFont = style.fontFamily || "sans-serif";

        const years = visibleNodes.flatMap((node) => (node.temporalFrom == null ? [] : [node.temporalFrom]));
        const minYear = years.length > 0 ? Math.min(...years) : 0;
        const maxYear = years.length > 0 ? Math.max(...years) : 0;

        graph = new Graph({ type: "directed", multi: true, allowSelfLoops: false });
        const positions = layoutNodes(visibleNodes, graphView);
        const maxDegree = Math.max(...visibleNodes.map((node) => node.degree), 1);
        for (const node of visibleNodes) {
          const position = positions.get(node.id) ?? { x: 0, y: 0 };
          const base = palette[categorySlot(node.category)] ?? "#8c9bb0";
          // Age encoding: older dated entries are paler; undated entries stay solid.
          const strength = node.temporalFrom == null || maxYear === minYear ? 1 : 0.4 + 0.6 * ((node.temporalFrom - minYear) / (maxYear - minYear));
          graph.addNode(String(node.id), { x: position.x, y: position.y, size: isHub(node.degree, maxDegree) ? 10 + node.degree * 0.3 : Math.max(4, 4 + node.degree * 0.6), color: mixHex(base, tokens.bg, strength), label: node.label });
        }
        const ids = new Set(visibleNodes.map((node) => node.id));
        edges.forEach((edge, index) => {
          if (graph && edge.src !== edge.dst && ids.has(edge.src) && ids.has(edge.dst) && graph.hasNode(String(edge.src)) && graph.hasNode(String(edge.dst))) {
            graph.addEdgeWithKey(`${edge.src}-${edge.dst}-${index}`, String(edge.src), String(edge.dst), { label: edge.rel, size: 1, color: tokens.edge, s: edge.src, t: edge.dst });
          }
        });
        decorateSeed(graph, selectedRef.current, tokens);

        renderer = new SigmaRenderer(graph, container, {
          // Labels are always enabled so the selected entry keeps its label; in "hover"
          // mode the threshold hides every other label until it is hovered.
          renderLabels: true,
          labelRenderedSizeThreshold: labelMode === "always" ? 6 : 100000,
          labelFont,
          labelColor: { color: ink },
          defaultDrawNodeLabel: drawNodeLabelWithBackground,
          // Draw the HOVER label with the same dark pill. Without this, sigma falls
          // back to its stock hover renderer (pale box + faint text) which was
          // unreadable on the dark canvas — the "invisible label on hover" bug.
          defaultDrawNodeHover: drawNodeLabelWithBackground,
          defaultNodeColor: "#8c9bb0",
          defaultEdgeColor: tokens.edge,
          zIndex: true,
          allowInvalidContainer: false,
          nodeReducer: (node, data) => (selectedRef.current != null && node === String(selectedRef.current) ? { ...data, forceLabel: true, zIndex: 4 } : data),
          edgeReducer: (_edge, data) => {
            const seed = selectedRef.current;
            return seed != null && (data.s === seed || data.t === seed) ? { ...data, color: tokens.edgeDirect, size: 2.4, zIndex: 1 } : data;
          },
        });
        renderer.on("clickNode", ({ node }) => {
          const id = Number(node);
          // Seed-ring decoration discs are not entries; ignore clicks on them.
          if (Number.isInteger(id)) {
            setSelected(id);
            setCopyState("idle");
          }
        });
        tokensRef.current = tokens;
        graphRef.current = graph;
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
      if (graphRef.current === graph) graphRef.current = null;
    };
  }, [edges, graphView, labelMode, visibleNodes]);

  // Selection changes restyle the live graph in place, so the camera is not reset.
  useEffect(() => {
    selectedRef.current = selected;
    // Keep keyboard focus from being lost when a card/close unmounts (WCAG 2.4.3):
    // move it to the entry heading after a user-initiated selection or close.
    if (userSelectedRef.current) {
      userSelectedRef.current = false;
      entryHeadingRef.current?.focus();
    }
    const graph = graphRef.current;
    const renderer = rendererRef.current;
    if (!graph || !renderer) return;
    try {
      decorateSeed(graph, selected, tokensRef.current);
      renderer.refresh();
    } catch {
      // The renderer may have been disposed between the state change and this effect.
    }
  }, [selected]);

  const selectedNode = selected == null ? null : nodeById.get(selected) ?? null;

  const { related, relatedTotal } = useMemo(() => {
    if (!selectedNode) return { related: [] as { node: GNode; shared: number }[], relatedTotal: 0 };
    const shared = new Map<number, number>();
    for (const edge of edges) {
      const other = edge.src === selectedNode.id ? edge.dst : edge.dst === selectedNode.id ? edge.src : null;
      if (other == null || other === selectedNode.id) continue;
      shared.set(other, (shared.get(other) ?? 0) + 1);
    }
    const ranked = Array.from(shared.entries())
      .flatMap(([id, count]) => {
        const node = nodeById.get(id);
        return node ? [{ node, shared: count }] : [];
      })
      .sort((a, b) => b.shared - a.shared || b.node.degree - a.node.degree || a.node.label.localeCompare(b.node.label));
    return { related: ranked.slice(0, RELATED_LIMIT), relatedTotal: ranked.length };
  }, [edges, nodeById, selectedNode]);

  // With nothing selected the rail still offers a way in: the most connected entries.
  const mostConnected = useMemo(() => (selectedNode ? [] : [...nodes].sort((a, b) => b.degree - a.degree || a.label.localeCompare(b.label)).slice(0, RELATED_LIMIT)), [nodes, selectedNode]);

  const sourceUrl = safeSource(selectedNode?.sourceUrl ?? selectedNode?.source ?? null);
  const listId = "graph-accessible-list";
  const animationMs = motionEnabled ? 200 : 1;

  function selectNode(id: number | null): void {
    userSelectedRef.current = true;
    // If the filter is hiding the chosen entry, clear it so the graph shows it.
    if (id != null && query.trim().length >= 2 && !visibleNodes.some((node) => node.id === id)) {
      setQuery("");
    }
    setSelected(id);
    setCopyState("idle");
  }

  function zoom(direction: "in" | "out"): void {
    const camera = rendererRef.current?.getCamera();
    if (!camera) return;
    void (direction === "in" ? camera.animatedZoom({ duration: animationMs }) : camera.animatedUnzoom({ duration: animationMs }));
  }

  function recentre(): void {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const camera = renderer.getCamera();
    const display = selected == null ? undefined : renderer.getNodeDisplayData(String(selected));
    if (display) void camera.animate({ x: display.x, y: display.y }, { duration: animationMs });
    else void camera.animatedReset({ duration: animationMs });
  }

  async function copyCitation(): Promise<void> {
    if (!selectedNode) return;
    const parts = [
      `${selectedNode.label}.`,
      "Manchester Mark Two (Oviscale).",
      `Recorded ${formatRecorded(selectedNode.recordedAt)}.`,
      `${window.location.origin}/node/${encodeURIComponent(selectedNode.slug)}`,
      sourceUrl ? `Source: ${sourceUrl.href}` : "Source: none recorded.",
      "Licence: CC BY-SA 4.0.",
    ];
    try {
      await navigator.clipboard.writeText(parts.join(" "));
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  function continueExploring(): void {
    const target = firstRelatedRef.current;
    if (!target) return;
    target.scrollIntoView({ block: "nearest", behavior: motionEnabled ? "smooth" : "auto" });
    target.focus({ preventScroll: true });
  }

  function onAsk(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setAskNotice(true);
  }

  const entryLine = selectedNode ? [capitalise(selectedNode.type), selectedNode.contentLocation, selectedNode.temporalFrom == null ? null : String(selectedNode.temporalFrom)].filter((part): part is string => Boolean(part)).join(" · ") : "";
  const railEntries = selectedNode ? related.map((entry) => entry.node) : mostConnected;

  return (
    <div data-graph-view={graphView} data-renderer="sigma-graphology" data-motion={motionEnabled ? "on" : "off"} className="gw">
      <div className="gw-context">
        <p className="gw-context-title"><strong>{selectedNode ? selectedNode.label : "No entry selected"}</strong><span>Graph workspace</span></p>
        <div className="gw-context-tools">
          <input value={query} onChange={(event) => setQuery(event.target.value)} type="search" placeholder="Filter entries" aria-label="Search the graph" aria-controls={listId} className="gw-search" />
          <div className="gw-segmented" role="group" aria-label="Graph or list view"><button type="button" aria-pressed={viewMode === "graph"} onClick={() => setViewMode("graph")}>Graph</button><button type="button" aria-pressed={viewMode === "list"} onClick={() => setViewMode("list")}>List</button></div>
          <div className="gw-segmented" role="group" aria-label="Relationship labels"><button type="button" aria-pressed={labelMode === "hover"} onClick={() => setLabelMode("hover")}>Labels on hover</button><button type="button" aria-pressed={labelMode === "always"} onClick={() => setLabelMode("always")}>Always</button></div>
          <button className="gw-ghost" type="button" aria-pressed={motionEnabled} onClick={() => setMotionEnabled((enabled) => !enabled)}>Motion {motionEnabled ? "on" : "off"}</button>
        </div>
      </div>

      <div className="gw-grid">
        <nav className="gw-related" aria-label="Selected entry and related entries">
          {selectedNode ? <>
            <div className="gw-rail-head"><h2 className="gw-eyebrow">Selected entry</h2></div>
            <div className="gw-cards">
              <div className="gw-card" aria-current="true">
                <span className="gw-card-rank" aria-hidden="true">●</span>
                <span className="gw-card-title">{selectedNode.label}</span>
                <span className="gw-card-meta"><CategoryDot category={selectedNode.category} />{capitalise(selectedNode.type)} · {selectedNode.category}</span>
                <span className="gw-card-foot"><EvidenceChip state={evidenceState(selectedNode)} /><span className="gw-card-rels">{selectedNode.degree.toLocaleString("en-GB")} relationship{selectedNode.degree === 1 ? "" : "s"}</span></span>
              </div>
            </div>
            <div className="gw-rail-sub"><h2 className="gw-eyebrow">Related · ranked by closeness</h2>{relatedTotal > related.length && <small>Top {related.length} of {relatedTotal.toLocaleString("en-GB")}</small>}</div>
          </> : <div className="gw-rail-head"><h2 className="gw-eyebrow">Most connected entries</h2></div>}
          {railEntries.length > 0 ? <ol className="gw-cards">
            {railEntries.map((node, index) => <li key={node.id}>
              <button type="button" className="gw-card" ref={index === 0 ? firstRelatedRef : undefined} onClick={() => selectNode(node.id)}>
                <span className="gw-card-rank">{index + 1}</span>
                <span className="gw-card-title">{node.label}</span>
                <span className="gw-card-meta"><CategoryDot category={node.category} />{capitalise(node.type)} · {node.category}</span>
                <span className="gw-card-foot"><EvidenceChip state={evidenceState(node)} /><span className="gw-card-rels">{node.degree.toLocaleString("en-GB")} relationship{node.degree === 1 ? "" : "s"}</span></span>
              </button>
            </li>)}
          </ol> : <p className="gw-rail-empty">{selectedNode ? "No recorded relationships for this entry yet." : "No entries are available."}</p>}
        </nav>

        <section className="gw-graph" aria-labelledby="gw-graph-heading">
          <h2 className="sr-only" id="gw-graph-heading">Relationship graph</h2>
          <div className="gw-graph-bar">
            <p className="gw-graph-stat" role="status" aria-live="polite">{visibleNodes.length.toLocaleString("en-GB")} entr{visibleNodes.length === 1 ? "y" : "ies"} · {visibleEdgeCount.toLocaleString("en-GB")} relationship{visibleEdgeCount === 1 ? "" : "s"}</p>
            <form className="gw-ask" onSubmit={onAsk}>
              <label className="sr-only" htmlFor="gw-ask-input">Ask the archive (preview, not yet connected)</label>
              <input id="gw-ask-input" type="text" placeholder="Ask the archive…" autoComplete="off" aria-describedby="gw-ask-note" />
              <button type="submit">Ask</button>
            </form>
            <div className="gw-segmented gw-modes" role="group" aria-label="Graph presentation"><button type="button" aria-pressed={graphView === "atlas"} onClick={() => setGraphView("atlas")}>Atlas</button><button type="button" aria-pressed={graphView === "constellation"} onClick={() => setGraphView("constellation")}>Constellation</button><button type="button" aria-pressed={graphView === "timeline"} onClick={() => setGraphView("timeline")}>Timeline</button></div>
          </div>
          <p className="gw-mode-caption">
            Each is a distinct layout. Atlas: clusters by community · Constellation: orbits by community · Timeline: ordered by recorded date, with undated entries in their own lane.
            <span className="sr-only" aria-live="polite"> Showing {MODE_NOTES[graphView]}.</span>
          </p>
          <p className="gw-ask-note" id="gw-ask-note" role="status">{askNotice ? "Ask the archive is a preview and is not connected yet. Use “Filter entries” to narrow the graph." : "Ask the archive is a preview, not yet connected."}</p>

          <div className="gw-canvas">
            <div ref={containerRef} className="oa-graph-surface" aria-hidden={viewMode === "list"} />
            <div className="gw-zoom" role="group" aria-label="Zoom">
              <button type="button" aria-label="Zoom in" onClick={() => zoom("in")}><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="M7 2.5v9M2.5 7h9" /></svg></button>
              <button type="button" aria-label="Zoom out" onClick={() => zoom("out")}><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="M2.5 7h9" /></svg></button>
              <button type="button" aria-label={selectedNode ? "Recentre on selected entry" : "Reset the graph view"} onClick={recentre}><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true" focusable="false"><circle cx="7" cy="7" r="3.2" /><path d="M7 1v2M7 11v2M1 7h2M11 7h2" /></svg></button>
            </div>
            <section id={listId} className={viewMode === "list" ? "oa-list-view" : "oa-list-view oa-list-view--alternative"} aria-label="Manchester knowledge graph list">
              <h1 id="graph-list-heading">Manchester, as one knowledge graph</h1><h2>Graph results</h2><p className="oa-list-intro">Use the list to browse every result with a keyboard or screen reader. Select a result to inspect its connections.</p>
              <ul>{visibleNodes.map((node) => <li key={node.id}><button type="button" className="oa-node-button" onClick={() => selectNode(node.id)}><strong>{node.label}</strong><span>{node.type}, {node.category}.</span></button></li>)}</ul>
            </section>
          </div>

          <div className="gw-legend">
            <ul aria-label="Categories and edge types">
              {legendCategories.map((category) => <li key={category}><CategoryDot category={category} />{category}</li>)}
              <li><i className="gw-line-direct" aria-hidden="true" />Direct</li>
              <li><i className="gw-line-far" aria-hidden="true" />Distant</li>
            </ul>
            <p className="gw-scale">
              <span className="gw-ramp" aria-hidden="true"><i className="gw-ramp-a1" /><i className="gw-ramp-a2" /><i className="gw-ramp-a3" /><i className="gw-ramp-a4" /></span>
              {timeSpan.dated === 0
                ? `no entry carries a date yet (${timeSpan.undated} undated)`
                : `${timeSpan.minYear}–${timeSpan.maxYear}, older → recent · ${timeSpan.undated} undated`}
              <span aria-hidden="true">·</span>
              <span className="gw-ramp" aria-hidden="true"><i className="gw-ramp-s1" /><i className="gw-ramp-s2" /><i className="gw-ramp-s3" /></span>
              size = relationships
            </p>
          </div>
        </section>

        <aside className="gw-entry" aria-labelledby="selected-node-heading">
          {selectedNode ? <div className="gw-entry-body">
            <button type="button" className="gw-close" onClick={() => selectNode(null)} aria-label="Close selected node">×</button>
            <div className="gw-entry-tags">
              <span className="gw-cat-tag"><CategoryDot category={selectedNode.category} />{selectedNode.category}</span>
              <EvidenceChip state={evidenceState(selectedNode)} />
            </div>
            <h2 id="selected-node-heading" ref={entryHeadingRef} tabIndex={-1}>{selectedNode.label}</h2>
            <p className="gw-entry-line">{entryLine}</p>
            <p className="gw-entry-count"><b>{selectedNode.degree.toLocaleString("en-GB")}</b> relationship{selectedNode.degree === 1 ? "" : "s"}</p>

            <div className="gw-actions">
              <a className="gw-btn gw-btn--primary" href={`/node/${encodeURIComponent(selectedNode.slug)}`}>Open entry</a>
              {sourceUrl
                ? <a className="gw-btn" href={sourceUrl.href} target="_blank" rel="noreferrer">Source URL</a>
                : <button className="gw-btn" type="button" disabled>Source URL<small>no source</small></button>}
              <button className="gw-btn" type="button" onClick={() => void copyCitation()}>Copy citation</button>
              <button className="gw-btn gw-btn--wide" type="button" onClick={continueExploring} disabled={related.length === 0}>Continue exploring</button>
            </div>
            <p className="gw-copy-status" role="status">{copyState === "copied" ? "Citation copied to the clipboard." : copyState === "failed" ? "Could not copy. Your browser blocked clipboard access." : ""}</p>

            <section className="gw-block" aria-labelledby="gw-prov-heading">
              <h3 className="gw-eyebrow" id="gw-prov-heading">Provenance</h3>
              <ol className="gw-timeline">
                <li className="gw-now"><p className="gw-k">Recorded</p><p className="gw-v"><time dateTime={selectedNode.recordedAt}>{formatRecorded(selectedNode.recordedAt)}</time></p></li>
                {selectedNode.contributorId && <li><p className="gw-k">Contributor</p><p className="gw-v gw-v--id">{selectedNode.contributorId}</p></li>}
                <li><p className="gw-k">Source</p>{sourceUrl ? <p className="gw-v gw-v--id">{sourceUrl.hostname}</p> : <p className="gw-v oa-missing">Evidence unavailable</p>}</li>
                <li><p className="gw-k">Attribution</p><p className="gw-v">Manchester Mark Two</p><p className="gw-d">An Oviscale project</p></li>
              </ol>
              <p className="gw-licence"><span>Licence <b>CC BY-SA 4.0</b>. Reuse with attribution, share alike.</span></p>
            </section>

            <section className="gw-block" aria-labelledby="gw-sum-heading">
              <h3 className="gw-eyebrow" id="gw-sum-heading">Archive summary</h3>
              <p className="gw-summary">
                {selectedNode.label} is recorded in the archive as a {selectedNode.type} entry in the {selectedNode.category} category
                {selectedNode.contentLocation ? `, located at ${selectedNode.contentLocation}` : ""}
                {selectedNode.temporalFrom == null ? "" : `, dated from ${selectedNode.temporalFrom}`}
                , with {selectedNode.degree.toLocaleString("en-GB")} recorded relationship{selectedNode.degree === 1 ? "" : "s"}.
              </p>
              <p className="gw-placeholder-note">Built from this entry’s recorded fields only; no written summary is held in this view. Open the entry for its evidence.</p>
            </section>
          </div> : <div className="gw-entry-body">
            <h2 id="selected-node-heading" ref={entryHeadingRef} tabIndex={-1} className="gw-entry-empty-title">No entry selected</h2>
            <p className="gw-entry-line">Choose an entry from the graph, the list or the most connected entries to see its provenance and relationships.</p>
          </div>}
        </aside>
      </div>
    </div>
  );
}
