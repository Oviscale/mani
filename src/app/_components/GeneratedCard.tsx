/**
 * The hero for an entry with no approved image: a typographic and geometric card,
 * deliberately unlike a photograph. The category picks the colour and motif family;
 * the slug picks the arrangement. Same inputs, same markup.
 *
 * A server component with SVG presentation attributes and class names only, because
 * the CSP nonce blocks anything inline and the page must render without JavaScript.
 */
import { categorySlot } from "@/lib/graph/palette";

const WIDTH = 1600;
const HEIGHT = 900;

/** FNV-1a, 32 bit. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** A whole number in [min, max], fixed by the seed and the name of the value. */
function pick(seed: string, name: string, min: number, max: number): number {
  return min + (hash(`${name}:${seed}`) % (max - min + 1));
}

const range = (length: number) => Array.from({ length }, (_, i) => i);

const MOTIFS = {
  rings(seed: string) {
    const cx = pick(seed, "x", 200, 1400);
    const cy = pick(seed, "y", 100, 700);
    const step = pick(seed, "step", 70, 130);
    return range(9).map((i) => <circle key={i} cx={cx} cy={cy} r={(i + 1) * step} />);
  },
  stripes(seed: string) {
    const angle = pick(seed, "angle", 20, 70);
    const gap = pick(seed, "gap", 90, 170);
    const shift = pick(seed, "shift", 0, gap - 1);
    return (
      <g transform={`rotate(${angle} ${WIDTH / 2} ${HEIGHT / 2})`}>
        {range(26).map((i) => <line key={i} x1={i * gap + shift - 900} y1={-900} x2={i * gap + shift - 900} y2={1800} />)}
      </g>
    );
  },
  tiles(seed: string) {
    return range(60).map((i) => {
      const size = pick(seed, `size${i}`, 30, 130);
      return <rect key={i} x={(i % 10) * 160 + (160 - size) / 2} y={Math.floor(i / 10) * 150 + (150 - size) / 2} width={size} height={size} />;
    });
  },
  chevrons(seed: string) {
    const rise = pick(seed, "rise", 80, 240);
    const gap = pick(seed, "gap", 90, 150);
    const peak = pick(seed, "peak", 300, 1300);
    return range(10).map((i) => {
      const y = i * gap;
      return <polyline key={i} points={`0,${y + rise} ${peak},${y} ${WIDTH},${y + rise}`} />;
    });
  },
};

const MOTIF_NAMES = Object.keys(MOTIFS) as (keyof typeof MOTIFS)[];

function initial(label: string): string {
  return (label.match(/[\p{L}\p{N}]/u)?.[0] ?? "◇").toLocaleUpperCase("en-GB");
}

export function GeneratedCard({ slug, label, category }: { slug: string; label: string; category: string }) {
  const slot = categorySlot(category);
  const motif = MOTIF_NAMES[slot % MOTIF_NAMES.length]!;
  return (
    <div className="nd-hero nd-hero--empty">
      <div className={`nd-art gw-cat-${slot}`} data-motif={motif} aria-hidden="true">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="xMidYMid slice" focusable="false">
          {MOTIFS[motif](`${category}/${slug}`)}
        </svg>
        <div className="nd-art-plate">
          <span className="nd-art-initial">{initial(label)}</span>
          <span className="nd-art-category">{category}</span>
        </div>
      </div>
      <p className="nd-art-note">
        <strong>No image yet</strong> · Generated graphic, not a photograph
      </p>
    </div>
  );
}
