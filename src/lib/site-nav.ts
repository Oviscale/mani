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
 */
export type NavItem = { href: string; label: string };

export const PRIMARY_NAV: readonly NavItem[] = [
  { href: "/", label: "Home" },
  { href: "/explore", label: "Explore" },
  { href: "/contribute", label: "Contribute" },
  { href: "/profile", label: "Profile" },
] as const;
