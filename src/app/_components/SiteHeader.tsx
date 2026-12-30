import Link from "next/link";
import { ACCOUNT_NAV, PRIMARY_NAV } from "@/lib/site-nav";

/**
 * The site header, rendered from the root layout so it appears on every public
 * route. It was previously inline in src/app/page.tsx, which meant node pages,
 * search and category pages carried no navigation at all.
 *
 * The nav carries the eight items the specification fixes, and below 1280px it is
 * a <details> disclosure rather than an inline row. The reason is measured, not
 * assumed: the eight labels need 749px of their own, so the bar holds them in one
 * 56px row only from about 1260px up. Left inline they wrapped to five rows and
 * made the fixed bar 219px tall at 320px and 173px at 390px - a fifth to a
 * quarter of a phone screen, permanently, on every route. Letting them overflow
 * instead is worse: a position: fixed element cannot be scrolled to, so four
 * links were measured off-screen at 320px and gone, not merely awkward (WCAG 2.2
 * 1.4.10 at the 320px floor).
 *
 * <details> is used because it discloses with no JavaScript. The site ships no
 * inline script on a static route - a CSP nonce would kill it - so a scripted
 * menu would simply not open. globals.css hides the summary and lays the panel
 * out as an inline row from 1280px up, which keeps --oa-head-h at one constant
 * 56px at every width; every rule that used to hard-code 56px reads the variable.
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
      <details className="oa-navmenu">
        <summary className="oa-navmenu-toggle">Menu</summary>
        <nav className="oa-nav" aria-label="Primary navigation">
          {PRIMARY_NAV.map((item) => (
            <Link key={item.href} href={item.href}>{item.label}</Link>
          ))}
        </nav>
      </details>
      <nav className="oa-nav oa-nav--account" aria-label="Account">
        {ACCOUNT_NAV.map((item) => (
          <Link key={item.href} href={item.href}>{item.label}</Link>
        ))}
      </nav>
    </header>
  );
}
