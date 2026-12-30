/**
 * The primary navigation, as data.
 *
 * It was previously inline in src/app/page.tsx and pointed at in-page anchors:
 * About -> #landing, Explore -> #graph-main, Contribute -> #contribute. Two
 * problems followed. The header existed on the homepage only, so node, search
 * and category pages had no navigation at all. And #graph-main is the <main>
 * element that *contains* #landing, so About and Explore scrolled to the same
 * place and the primary call to action never reached the graph.
 *
 * Declaring the links here lets a test assert that each one resolves to a route
 * that actually exists. /explore, /contribute and /about were all advertised
 * somewhere and all returned 404 in production.
 *
 * The list below is the eight items spec/SPECIFICATION.md section 11 and
 * GOVERNANCE.md both fix: Explore, Contribute, What we believe, Who we are,
 * Governance, Learn, Data & licences, Contact. Six of them had no route at all
 * until 30 December 2026 - the whole governance half of the site existed only as
 * files in the repository. tests/unit/site-nav.test.ts holds this list against the
 * specification text, so the nav and the spec cannot drift apart.
 *
 * Home is not in the list because the brandmark is the home link and already
 * carries an accessible name.
 */
export type NavItem = { href: string; label: string };

export const PRIMARY_NAV: readonly NavItem[] = [
  { href: "/explore", label: "Explore" },
  { href: "/contribute", label: "Contribute" },
  { href: "/what-we-believe", label: "What we believe" },
  { href: "/who-we-are", label: "Who we are" },
  { href: "/governance", label: "Governance" },
  { href: "/learn", label: "Learn" },
  { href: "/data-and-licences", label: "Data & licences" },
  { href: "/contact", label: "Contact" },
] as const;

/**
 * The account link, kept out of PRIMARY_NAV.
 *
 * The specification fixes the site nav at eight items and Profile is not one of
 * them, but the route exists and has to be reachable from somewhere. It sits beside
 * the nav rather than in it, so the eight stay the eight.
 */
export const ACCOUNT_NAV: readonly NavItem[] = [{ href: "/profile", label: "Profile" }] as const;
