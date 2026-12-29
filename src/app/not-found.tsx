import Link from "next/link";

// The site-wide metadata in layout.tsx sets alternates: { canonical: "/" }, so
// without an override a 404 told crawlers it was canonically the homepage.
export const metadata = {
  title: "Page not found",
  robots: { index: false, follow: false },
  alternates: { canonical: null },
};

// Per request, so the nonce reaches the scripts. A 404 served nonce-free script
// tags under a nonce-bearing header, which blocked all JavaScript on every
// missing route.
export const dynamic = "force-dynamic";

// Custom 404. Next.js's built-in not-found page applies an inline `style` attribute,
// which the nonce-based CSP (style-src 'self' 'nonce-…', no 'unsafe-inline') blocks,
// producing a console CSP error on every missing route. This page styles itself with
// classes from globals.css instead, so a 404 is clean and on-theme.
export default function NotFound() {
  return (
    <section className="nf" aria-labelledby="nf-title">
      <div className="nf-card">
        <p className="nf-code" aria-hidden="true">404</p>
        <h1 id="nf-title" className="nf-title">This page isn&rsquo;t in the graph</h1>
        <p className="nf-sub">The entry or page you were looking for doesn&rsquo;t exist, or it may have moved.</p>
        <Link className="nf-home" href="/">Back to Manchester Mark Two</Link>
      </div>
    </section>
  );
}
