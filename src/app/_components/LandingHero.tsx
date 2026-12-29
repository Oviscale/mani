// Landing hero for the homepage: a dark "constellation" cover that leads into the
// graph. Server-rendered (no client JS) so answer engines and no-JS crawlers get the
// full copy and the real, cited node cards. The ambient squares are a fixed,
// deterministic set so the server and client markup always match.

import { PUBLIC_STATS } from "@/lib/stats/public-stats";
import { CommonsImage } from "@/app/_components/CommonsImage";

export type FeaturedCard = {
  slug: string;
  label: string;
  category: string;
  media_url: string | null;
  media_alt: string | null;
};

type Props = {
  nodeCount: number;
  edgeCount: number;
  citedCount: number;
  imageCount: number;
  featured: FeaturedCard[];
};

// A fixed scatter of accent squares. Hand-tuned positions keep them out of the
// centre text column so the copy stays legible; colours cycle the category palette.
const SQUARES: { x: number; y: number; s: number; c: string; fill: boolean; d: number }[] = [
  { x: 4, y: 14, s: 14, c: "var(--teal)", fill: true, d: 0 },
  { x: 9, y: 40, s: 9, c: "#8b7cf6", fill: false, d: 1.5 },
  { x: 3, y: 66, s: 16, c: "#4ea8de", fill: true, d: 3 },
  { x: 13, y: 84, s: 8, c: "#f4b740", fill: true, d: 2.2 },
  { x: 7, y: 24, s: 6, c: "#e4604f", fill: false, d: 4 },
  { x: 16, y: 55, s: 11, c: "var(--teal)", fill: true, d: 0.8 },
  { x: 2, y: 90, s: 7, c: "#8b7cf6", fill: true, d: 3.6 },
  { x: 20, y: 10, s: 9, c: "#f4b740", fill: false, d: 2 },
  { x: 86, y: 12, s: 15, c: "var(--teal)", fill: true, d: 1.1 },
  { x: 92, y: 30, s: 10, c: "#e4604f", fill: true, d: 2.7 },
  { x: 81, y: 22, s: 7, c: "#4ea8de", fill: false, d: 4.2 },
  { x: 95, y: 52, s: 13, c: "#8b7cf6", fill: true, d: 0.4 },
  { x: 88, y: 46, s: 6, c: "#f4b740", fill: true, d: 3.1 },
  { x: 97, y: 72, s: 9, c: "var(--teal)", fill: false, d: 1.9 },
  { x: 83, y: 64, s: 12, c: "#4ea8de", fill: true, d: 2.5 },
  { x: 90, y: 86, s: 8, c: "#e4604f", fill: false, d: 3.8 },
  { x: 78, y: 80, s: 6, c: "#f4b740", fill: true, d: 1.3 },
  { x: 73, y: 8, s: 7, c: "#8b7cf6", fill: true, d: 2.9 },
  { x: 50, y: 6, s: 8, c: "var(--teal)", fill: false, d: 0.6 },
  { x: 62, y: 92, s: 9, c: "#4ea8de", fill: true, d: 3.3 },
  { x: 38, y: 94, s: 7, c: "#f4b740", fill: true, d: 1.7 },
  { x: 29, y: 90, s: 6, c: "#e4604f", fill: false, d: 4.5 },
];

/** Category -> a stable slug used as a CSS hook ([data-cat]) so each card's accent
 *  can be tied to the hero-square palette without an inline style (CSP-blocked). */
const catSlug = (category: string) =>
  category.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export default function LandingHero({ nodeCount, edgeCount, citedCount, imageCount, featured }: Props) {
  const cards = featured.slice(0, 8);
  return (
    <section id="landing" className="lh" aria-labelledby="lh-title">
      {/* Position, size, colour and delay for each square live in globals.css as
          .lh-sq:nth-child(n) rules — NOT inline styles, which the nonce-based CSP
          (style-src 'self' 'nonce-…') blocks, so inline-styled squares never render. */}
      <div className="lh-field" aria-hidden="true">
        {SQUARES.map((q, i) => (
          <span key={i} className={`lh-sq ${q.fill ? "is-fill" : "is-out"}`}>
            <i />
          </span>
        ))}
      </div>

      <div className="lh-wrap">
        <p className="lh-eyebrow">Greater Manchester · mapped and sourced</p>
        <h1 id="lh-title" className="lh-title">
          Everything that makes <em>Manchester</em>, Manchester.
        </h1>
        <p className="lh-sub">
          People, places, football, music, co-ops and the words we actually say, gathered into one
          connected map of the city. Every entry shows the sources behind it, and how many.
        </p>
        <div className="lh-cta">
          <a className="lh-btn lh-btn--primary" href="/explore">Explore the graph →</a>
          <a className="lh-btn lh-btn--ghost" href="#lh-featured">See what&rsquo;s inside</a>
        </div>
        <dl className="lh-stat">
          <div><dt>{nodeCount.toLocaleString("en-GB")}</dt><dd>{PUBLIC_STATS.entries.label}</dd></div>
          <div><dt>{edgeCount.toLocaleString("en-GB")}</dt><dd>{PUBLIC_STATS.connections.label}</dd></div>
          <div><dt>{citedCount.toLocaleString("en-GB")}</dt><dd>{PUBLIC_STATS.writtenUp.label}</dd></div>
          <div><dt>{imageCount.toLocaleString("en-GB")}</dt><dd>{PUBLIC_STATS.images.label}</dd></div>
        </dl>

        {cards.length > 0 && (
          <ul className="lh-cards" id="lh-featured" aria-label="A few entries from the graph">
            {cards.map((c) => (
              <li key={c.slug}>
                <a className="lh-card" data-cat={catSlug(c.category)} href={`/node/${encodeURIComponent(c.slug)}`}>
                  {c.media_url ? (
                    <span className="lh-card-img">
                      <CommonsImage original={c.media_url} width={400} alt={c.media_alt || c.label} sizes="(max-width: 860px) 50vw, (max-width: 1200px) 25vw, 250px" />
                    </span>
                  ) : (
                    // No reviewed image: a palette tile matching the hero squares, not a
                    // fabricated photo. The accent comes from the card's [data-cat] rule.
                    <span className="lh-card-img lh-card-img--tile" aria-hidden="true"><i /></span>
                  )}
                  <span className="lh-card-meta">
                    <strong>{c.label}</strong>
                    <span>{c.category} · cited</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
