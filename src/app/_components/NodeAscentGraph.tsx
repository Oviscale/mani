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
  evidenced: boolean;
  sourceUrl: string | null;
};
export type GEdge = { src: number; dst: number; rel: string; confidence: number };
type Pos = { x: number; y: number; vx: number; vy: number };

<<<<<<< Updated upstream
const BG = "#0B0F17";
const TEXT = "#E6EAF0";
const DIM = "#8894A6";
=======
type GraphView = "atlas" | "constellation" | "living-map";
type EvidenceState = "evidenced" | "unverified";
type GraphTokens = { bg: string; seed: string; halo: string; edge: string; edgeDirect: string };

const CATEGORY_SLOTS = 20;
const RELATED_LIMIT = 12;
const SEED_DECORATION_KEYS = ["seed-halo", "seed-ring", "seed-gap"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const FALLBACK_TOKENS: GraphTokens = { bg: "#0b1017", seed: "#22D3AA", halo: "rgba(34,211,170,0.14)", edge: "#3a4964", edgeDirect: "#3ee3bd" };
const MODE_NOTES: Record<GraphView, string> = {
  atlas: "Atlas — clusters by community",
  constellation: "Constellation — orbits by community",
  "living-map": "Living Map — time-ordered flow",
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

/** Stable palette slot (0-19) for a category; the colours themselves live in globals.css as --cat-N. */
function categorySlot(category: string): number {
  const known = (CATEGORIES as readonly string[]).indexOf(category);
  if (known >= 0) return known % CATEGORY_SLOTS;
  let hash = 0;
  for (let index = 0; index < category.length; index += 1) hash = (hash * 31 + category.charCodeAt(index)) >>> 0;
  return hash % CATEGORY_SLOTS;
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
  context.fillStyle = "rgba(9, 14, 21, 0.86)";
  context.beginPath();
  if (typeof context.roundRect === "function") context.roundRect(bx, by, bw, bh, 5);
  else context.rect(bx, by, bw, bh);
  context.fill();
  context.fillStyle = settings.labelColor?.color ?? "#e7edf0";
  context.fillText(data.label, x, y);
}

function EvidenceChip({ state }: { state: EvidenceState }) {
  return <span className={`gw-chip gw-chip--${state}`}>{state === "evidenced" ? "Evidenced" : "Unverified"}</span>;
}

function CategoryDot({ category }: { category: string }) {
  return <i className={`gw-cat-dot gw-cat-${categorySlot(category)}`} aria-hidden="true" />;
}
>>>>>>> Stashed changes

export default function NodeAscentGraph({ nodes, edges }: { nodes: GNode[]; edges: GEdge[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [labelMode, setLabelMode] = useState<"hover" | "always">("hover");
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
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
  }, [nodes, edges]);

  // mirror UI state into the ref the draw loop reads, then redraw
  useEffect(() => {
    ui.current.selected = selected;
    ui.current.labelMode = labelMode;
    ui.current.query = query;
    drawRef.current();
  }, [labelMode, selected, query]);

<<<<<<< Updated upstream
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
=======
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
      "Manchester Mark Two (Manchester AI Guild).",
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
>>>>>>> Stashed changes

  return (
    <div ref={wrapRef} style={{ position: "absolute", inset: 0 }}>
      <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, display: "block" }} aria-hidden="true" />
      <div className="oa-controls">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search the graph"
          aria-label="Search the graph"
          className="oa-search"
        />
        <div className="oa-toggle" role="group" aria-label="Relationship labels">
          <button aria-pressed={labelMode === "hover"} onClick={() => setLabelMode("hover")}>
            Labels on hover
          </button>
          <button aria-pressed={labelMode === "always"} onClick={() => setLabelMode("always")}>
            Always
          </button>
        </div>
      </div>
      {sel && (
        <aside className="oa-panel" aria-live="polite">
          <div className="oa-t" style={{ color: typeColor(sel.type) }}>
            {sel.type} · {sel.category}
          </div>
          <h2>{sel.label}</h2>
          <ul>
            {rels.map((r, i) => (
              <li key={i}>
                <span className="oa-rel">{r.rel}</span>
                {r.label}
              </li>
            ))}
          </ul>
          <button className="oa-close" onClick={() => setSelected(null)} aria-label="Close">
            ×
          </button>
        </aside>
      )}
    </div>
  );
}
