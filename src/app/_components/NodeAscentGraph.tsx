"use client";

import { useEffect, useRef, useState } from "react";
import { typeColor, clusterCentroids, isHub } from "@/lib/graph/layout";

export type GNode = {
  id: number;
  slug: string;
  label: string;
  type: string;
  category: string;
  community: string | null;
  degree: number;
};
export type GEdge = { src: number; dst: number; rel: string; confidence: number };
type Pos = { x: number; y: number; vx: number; vy: number };

const BG = "#0B0F17";
const TEXT = "#E6EAF0";
const DIM = "#8894A6";

export default function NodeAscentGraph({ nodes, edges }: { nodes: GNode[]; edges: GEdge[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [labelMode, setLabelMode] = useState<"hover" | "always">("hover");
  const [viewMode, setViewMode] = useState<"graph" | "list">("graph");
  const [graphView, setGraphView] = useState<"atlas" | "constellation" | "living-map">("atlas");
  const [motionEnabled, setMotionEnabled] = useState(true);
  const [query, setQuery] = useState("");

  // refs the draw loop reads (so React state changes redraw without re-simulating)
  const ui = useRef({ hover: null as number | null, selected: null as number | null, labelMode, query });
  const drawRef = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const reduce = !motionEnabled || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const byId = new Map<number, GNode>(nodes.map((n) => [n.id, n]));
    let maxDeg = 1;
    for (const n of nodes) maxDeg = Math.max(maxDeg, n.degree);

    // layout
    const WD = 1900;
    const HT = 1200;
    const comms = Array.from(new Set(nodes.map((n) => n.community ?? "_")));
    const cent = clusterCentroids(comms, WD, HT);
    const pos = new Map<number, Pos>();
    for (const n of nodes) {
      const c = cent[n.community ?? "_"] ?? { x: WD / 2, y: HT / 2 };
      const a = Math.random() * 6.283;
      const r = 40 + Math.random() * 110;
      pos.set(n.id, { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r, vx: 0, vy: 0 });
    }
    const arr = nodes.map((n) => ({ n, p: pos.get(n.id)! }));
    for (let it = 0; it < 220; it++) {
      for (let i = 0; i < arr.length; i++) {
        const ai = arr[i];
        if (!ai) continue;
        const a = ai.p;
        for (let j = i + 1; j < arr.length; j++) {
          const aj = arr[j];
          if (!aj) continue;
          const b = aj.p;
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          let d2 = dx * dx + dy * dy;
          if (d2 < 1) d2 = 1;
          if (d2 > 160000) continue;
          const d = Math.sqrt(d2);
          const f = (ai.n.community === aj.n.community ? 900 : 420) / d2;
          a.vx += (dx / d) * f;
          a.vy += (dy / d) * f;
          b.vx -= (dx / d) * f;
          b.vy -= (dy / d) * f;
        }
      }
      for (const e of edges) {
        const a = pos.get(e.src);
        const b = pos.get(e.dst);
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 1;
        const f = (d - 90) * 0.03;
        a.vx += (dx / d) * f;
        a.vy += (dy / d) * f;
        b.vx -= (dx / d) * f;
        b.vy -= (dy / d) * f;
      }
      for (const { n, p } of arr) {
        const c = cent[n.community ?? "_"] ?? { x: WD / 2, y: HT / 2 };
        p.vx += (c.x - p.x) * 0.012;
        p.vy += (c.y - p.y) * 0.012;
        p.vx *= 0.84;
        p.vy *= 0.84;
        p.x += p.vx;
        p.y += p.vy;
      }
    }

    const cam = { x: WD / 2, y: HT / 2, s: 1 };
    let W = 0;
    let H = 0;
    const bbox = () => {
      let x0 = 1e9;
      let y0 = 1e9;
      let x1 = -1e9;
      let y1 = -1e9;
      for (const p of pos.values()) {
        x0 = Math.min(x0, p.x);
        y0 = Math.min(y0, p.y);
        x1 = Math.max(x1, p.x);
        y1 = Math.max(y1, p.y);
      }
      return { x0, y0, x1, y1 };
    };
    const fit = () => {
      const b = bbox();
      const gw = b.x1 - b.x0 || 1;
      const gh = b.y1 - b.y0 || 1;
      cam.x = (b.x0 + b.x1) / 2;
      cam.y = (b.y0 + b.y1) / 2;
      cam.s = Math.max(0.1, Math.min((W - 140) / gw, (H - 140) / gh));
    };
    const P = (x: number, y: number) => ({ x: W / 2 + (x - cam.x) * cam.s, y: H / 2 + (y - cam.y) * cam.s });
    const toWorld = (sx: number, sy: number) => ({ x: (sx - W / 2) / cam.s + cam.x, y: (sy - H / 2) / cam.s + cam.y });
    const nr = (n: GNode) => (isHub(n.degree, maxDeg) ? 11 + n.degree * 0.2 : Math.max(3.5, 4 + n.degree * 0.5));
    const rgba = (hex: string, al: number) => {
      const h = hex.replace("#", "");
      return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${al})`;
    };

    let settle = reduce ? 1 : 0;

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, W, H);
      const k = settle;
      const q = ui.current.query.trim().toLowerCase();
      const match = (n: GNode) => q.length >= 2 && (n.label.toLowerCase().includes(q) || n.type.includes(q));
      const scoped = q.length >= 2;
      const hl = ui.current.hover ?? ui.current.selected;
      const hlComm = hl != null ? byId.get(hl)?.community : null;

      for (const e of edges) {
        const a = byId.get(e.src);
        const b = byId.get(e.dst);
        if (!a || !b) continue;
        const pa0 = pos.get(e.src)!;
        const pb0 = pos.get(e.dst)!;
        const pa = P(pa0.x, pa0.y);
        const pb = P(pb0.x, pb0.y);
        const on = hl != null && (a.id === hl || b.id === hl);
        const dim = (scoped && !(match(a) && match(b))) || (hlComm && a.community !== hlComm && b.community !== hlComm && !on);
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.strokeStyle = on ? "rgba(34,211,170,0.9)" : rgba(TEXT, 0.1 * k);
        ctx.lineWidth = on ? 1.6 : 1;
        ctx.globalAlpha = dim ? 0.18 : 1;
        ctx.stroke();
        ctx.globalAlpha = 1;
        const showLbl = (ui.current.labelMode === "always" && cam.s > 0.55) || on;
        if (showLbl) {
          const mx = (pa.x + pb.x) / 2;
          const my = (pa.y + pb.y) / 2;
          ctx.font = '500 10px "IBM Plex Mono",monospace';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const w = ctx.measureText(e.rel).width;
          ctx.fillStyle = BG;
          ctx.globalAlpha = 0.8;
          ctx.fillRect(mx - w / 2 - 3, my - 7, w + 6, 13);
          ctx.globalAlpha = 1;
          ctx.fillStyle = on ? typeColor(a.type) : DIM;
          ctx.fillText(e.rel, mx, my);
        }
      }

      for (const n of nodes) {
        const p0 = pos.get(n.id)!;
        const p = P(p0.x, p0.y);
        const r = nr(n) * (0.5 + 0.5 * k);
        const col = typeColor(n.type);
        const dim = (scoped && !match(n)) || (hlComm && n.community !== hlComm && n.id !== hl);
        if (isHub(n.degree, maxDeg)) {
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4);
          g.addColorStop(0, rgba(col, dim ? 0.1 : 0.33));
          g.addColorStop(1, rgba(col, 0));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r * 4, 0, 7);
          ctx.fill();
        }
        ctx.globalAlpha = dim ? 0.25 : 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, n.id === hl ? r * 1.4 : r, 0, 7);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = BG;
        ctx.stroke();
        if (n.id === hl) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, r * 1.4 + 4, 0, 7);
          ctx.lineWidth = 2;
          ctx.strokeStyle = "#fff";
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      // labels: hubs + hovered/selected neighbourhood
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const placed: { x: number; y: number; w: number }[] = [];
      const label = (n: GNode, force: boolean) => {
        const p0 = pos.get(n.id)!;
        const p = P(p0.x, p0.y);
        if (p.x < 0 || p.x > W || p.y < 54 || p.y > H) return;
        const r = nr(n);
        ctx.font = `${force ? "600 13px" : "500 11.5px"} "Hanken Grotesk",sans-serif`;
        const w = ctx.measureText(n.label).width;
        const bx = p.x + r + 5;
        const by = p.y;
        for (const o of placed) if (bx < o.x + o.w && bx + w + 4 > o.x && by - 7 < o.y + 14 && by + 7 > o.y && !force) return;
        placed.push({ x: bx, y: by - 7, w: w + 4 });
        ctx.lineWidth = 3;
        ctx.strokeStyle = BG;
        ctx.strokeText(n.label, bx, by);
        ctx.fillStyle = force ? typeColor(n.type) : TEXT;
        ctx.globalAlpha = force ? 1 : 0.9;
        ctx.fillText(n.label, bx, by);
        ctx.globalAlpha = 1;
      };
      for (const n of nodes) if (isHub(n.degree, maxDeg) && k > 0.5) label(n, false);
      if (hl != null) {
        const self = byId.get(hl);
        if (self) label(self, true);
        for (const e of edges) {
          if (e.src === hl) label(byId.get(e.dst)!, true);
          if (e.dst === hl) label(byId.get(e.src)!, true);
        }
      }
    };
    drawRef.current = draw;

    const resize = () => {
      W = wrap.clientWidth;
      H = wrap.clientHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      fit();
      draw();
    };
    resize();

    // settle animation
    if (!reduce) {
      const t0 = performance.now();
      const step = (t: number) => {
        const pr = Math.min((t - t0) / 800, 1);
        settle = 1 - Math.pow(1 - pr, 3);
        draw();
        if (pr < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }

    const nodeAt = (sx: number, sy: number) => {
      let best: GNode | null = null;
      let bd = 18;
      for (const n of nodes) {
        const p0 = pos.get(n.id)!;
        const p = P(p0.x, p0.y);
        const d = Math.hypot(p.x - sx, p.y - sy);
        if (d < nr(n) + 6 && d < bd) {
          bd = d;
          best = n;
        }
      }
      return best;
    };

    let drag = false;
    let ds = { x: 0, y: 0, cx: 0, cy: 0 };
    let dn: GNode | null = null;
    let moved = false;
    const onDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      moved = false;
      const n = nodeAt(e.offsetX, e.offsetY);
      if (n) dn = n;
      else {
        drag = true;
        ds = { x: e.offsetX, y: e.offsetY, cx: cam.x, cy: cam.y };
      }
    };
    const onMove = (e: PointerEvent) => {
      if (drag) {
        moved = true;
        cam.x = ds.cx - (e.offsetX - ds.x) / cam.s;
        cam.y = ds.cy - (e.offsetY - ds.y) / cam.s;
        draw();
        return;
      }
      if (dn) {
        moved = true;
        const w = toWorld(e.offsetX, e.offsetY);
        const p = pos.get(dn.id)!;
        p.x = w.x;
        p.y = w.y;
        draw();
        return;
      }
      const h = nodeAt(e.offsetX, e.offsetY);
      const id = h ? h.id : null;
      if (id !== ui.current.hover) {
        ui.current.hover = id;
        canvas.style.cursor = h ? "pointer" : "default";
        draw();
      }
    };
    const onUp = () => {
      const wasN = dn;
      const wasD = moved;
      drag = false;
      dn = null;
      if (wasN && !wasD) setSelected(wasN.id);
      else if (!wasN && !wasD) setSelected(null);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const w = toWorld(e.offsetX, e.offsetY);
      cam.s = Math.max(0.08, Math.min(3, cam.s * Math.exp(-e.deltaY * 0.0012)));
      const w2 = toWorld(e.offsetX, e.offsetY);
      cam.x += w.x - w2.x;
      cam.y += w.y - w2.y;
      draw();
    };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("resize", resize);
    return () => {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", resize);
    };
  }, [nodes, edges, motionEnabled]);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setMotionEnabled(!preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  // mirror UI state into the ref the draw loop reads, then redraw
  useEffect(() => {
    ui.current.selected = selected;
    ui.current.labelMode = labelMode;
    ui.current.query = query;
    drawRef.current();
  }, [labelMode, selected, query]);

  const sel = selected != null ? nodes.find((n) => n.id === selected) ?? null : null;
  const rels =
    sel == null
      ? []
      : edges
          .filter((e) => e.src === sel.id || e.dst === sel.id)
          .slice(0, 10)
          .map((e) => {
            const other = nodes.find((n) => n.id === (e.src === sel.id ? e.dst : e.src));
            return { rel: e.rel, label: other?.label ?? "", type: other?.type ?? "work" };
          });

  const neighbours = new Map<number, string[]>();
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const edge of edges) {
    const source = byId.get(edge.src);
    const target = byId.get(edge.dst);
    if (source && target) {
      (neighbours.get(source.id) ?? neighbours.set(source.id, []).get(source.id)!).push(`${edge.rel} ${target.label}`);
    }
  }
  const listId = "graph-accessible-list";
  const normalizedQuery = query.trim().toLowerCase();
  const visibleNodes = normalizedQuery.length >= 2
    ? nodes.filter((n) => n.label.toLowerCase().includes(normalizedQuery) || n.type.includes(normalizedQuery))
    : nodes;
  const resultCount = visibleNodes.length;

  return (
    <div ref={wrapRef} className={`oa-graph-layer oa-graph-layer--${graphView}`}>
      <canvas ref={canvasRef} className="oa-graph-surface" aria-hidden="true" />
      <div className="oa-controls">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search the graph"
          aria-label="Search the graph"
          aria-controls={listId}
          className="oa-search"
        />
        <p className="oa-result-count" role="status" aria-live="polite">
          {resultCount.toLocaleString("en-GB")} result{resultCount === 1 ? "" : "s"}
        </p>
        <div className="oa-toggle" role="group" aria-label="Graph or list view">
          <button type="button" aria-pressed={viewMode === "graph"} onClick={() => setViewMode("graph")}>
            Graph
          </button>
          <button type="button" aria-pressed={viewMode === "list"} onClick={() => setViewMode("list")}>
            List
          </button>
        </div>
        <div className="oa-toggle" role="group" aria-label="Graph presentation">
          <button type="button" aria-pressed={graphView === "atlas"} onClick={() => setGraphView("atlas")}>Atlas</button>
          <button type="button" aria-pressed={graphView === "constellation"} onClick={() => setGraphView("constellation")}>Constellation</button>
          <button type="button" aria-pressed={graphView === "living-map"} onClick={() => setGraphView("living-map")}>Living Map</button>
        </div>
        <div className="oa-toggle" role="group" aria-label="Relationship labels">
          <button type="button" aria-pressed={labelMode === "hover"} onClick={() => setLabelMode("hover")}>
            Labels on hover
          </button>
          <button type="button" aria-pressed={labelMode === "always"} onClick={() => setLabelMode("always")}>
            Always
          </button>
        </div>
        <button className="oa-motion" type="button" aria-pressed={!motionEnabled} onClick={() => setMotionEnabled((enabled) => !enabled)}>
          Motion {motionEnabled ? "on" : "off"}
        </button>
      </div>
      <section id={listId} className={viewMode === "list" ? "oa-list-view" : "oa-list-view oa-list-view--alternative"} aria-label="Manchester knowledge graph list">
        <h1 id="graph-list-heading">Manchester, as one knowledge graph</h1>
        <h2>Graph results</h2>
        <p className="oa-list-intro">Use the list to browse every result with a keyboard or screen reader. Select a result to inspect its connections.</p>
        <ul>
          {visibleNodes.map((node) => (
            <li key={node.id}>
              <button type="button" className="oa-node-button" onClick={() => setSelected(node.id)}>
                <strong>{node.label}</strong>
                <span>{node.type}, {node.category}.</span>
                {(neighbours.get(node.id) ?? []).length > 0 && <span>Connections: {(neighbours.get(node.id) ?? []).join("; ")}.</span>}
              </button>
            </li>
          ))}
        </ul>
      </section>
      {sel && (
        <aside className="oa-panel" aria-labelledby="selected-node-heading" aria-live="polite">
          <div className={`oa-t oa-t--${sel.type}`}>
            {sel.type} · {sel.category}
          </div>
          <h2 id="selected-node-heading">{sel.label}</h2>
          <ul>
            {rels.map((r, i) => (
              <li key={i}>
                <span className="oa-rel">{r.rel}</span>
                {r.label}
              </li>
            ))}
          </ul>
          <button type="button" className="oa-close" onClick={() => setSelected(null)} aria-label="Close selected node">
            ×
          </button>
        </aside>
      )}
    </div>
  );
}
