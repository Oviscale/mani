import Link from "next/link";
import { PRIMARY_NAV } from "@/lib/site-nav";

/**
 * The site header, rendered from the root layout so it appears on every public
 * route. It was previously inline in src/app/page.tsx, which meant node pages,
 * search and category pages carried no navigation at all.
 */
export function SiteHeader() {
  return (
    <header className="oa-brand" aria-label="Manchester Mark Two">
      <Link className="oa-brandmark" href="/" aria-label="Oviscale: Manchester, an open knowledge graph, home">
        <svg className="oa-logo" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
          <g fill="#E6EAF0">
            <circle cx="32" cy="10" r="3.4" /><circle cx="44.93" cy="49.8" r="3.4" /><circle cx="32" cy="54" r="3.4" />
            <circle cx="19.07" cy="49.8" r="3.4" /><circle cx="11.08" cy="38.8" r="3.4" /><circle cx="11.08" cy="25.2" r="3.4" />
            <circle cx="19.07" cy="14.2" r="3.4" /><circle cx="32" cy="32" r="3" />
          </g>
          <path d="M43 12.95 A22 22 0 0 1 51.05 43" fill="none" stroke="#22D3AA" strokeWidth="10" strokeLinecap="round" />
          <circle cx="51.05" cy="43" r="6.2" fill="#22D3AA" />
        </svg>
        <span className="oa-wm"><b>O</b>viscale</span>
      </Link>
      <span className="oa-sub">Manchester · an open knowledge graph</span>
      <nav className="oa-nav" aria-label="Primary navigation">
        {PRIMARY_NAV.map((item) => (
          <Link key={item.href} href={item.href}>{item.label}</Link>
        ))}
      </nav>
    </header>
  );
}
