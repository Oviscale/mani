import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { Hanken_Grotesk, IBM_Plex_Mono, Fraunces } from "next/font/google";
import { PUBLIC_SITE_URL, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";
import { jsonLdScript, siteJsonLd } from "@/lib/graph/jsonld";
import { SiteHeader } from "@/app/_components/SiteHeader";
import { SiteFooter } from "@/app/_components/SiteFooter";
import "./globals.css";

// Nine font files were preloaded on every route and Chrome warned that five of
// them went unused within its window, on all 27 pages of a live sweep. The
// weights are not the problem: 400, 500, 600, 700 and 900 are each used in the
// stylesheet, and the italic display face renders .lh-title em. The problem is
// preloading all of them everywhere, including on /login and /profile, which
// render a card of body text.
//
// Nothing is preloaded, including the UI face, because the preload was not
// working. Measured against the deployed preview: the one file Next preloaded,
// 313510e2713fb214-s.p.woff2, was requested TWICE on every page. The preload
// never matched the @font-face request, so each page downloaded its primary
// latin font twice and Chrome warned that the preload went unused - while
// document.fonts confirmed the face WAS loaded and applied to body and h1.
//
// The response is not at fault: Cache-Control is public, max-age=31536000,
// immutable and Access-Control-Allow-Origin is *. Next emits the link with
// crossorigin="" (correct for a font) and nonce="" - an empty nonce, which is
// where the match most likely fails. Rather than work around the framework,
// the link is gone: one fetch instead of two, and the metric-matched
// "Hanken Grotesk Fallback" that next/font already generates covers the gap
// that display: "swap" opens.
const ui = Hanken_Grotesk({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-ui", display: "swap", preload: false });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "swap", preload: false });
const display = Fraunces({ subsets: ["latin"], weight: ["400", "600", "900"], style: ["normal", "italic"], variable: "--font-display", display: "swap", preload: false });

export const metadata: Metadata = {
  metadataBase: new URL(PUBLIC_SITE_URL),
  title: { default: `${SITE_NAME}: The Deep Manchester Knowledge Graph`, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
  applicationName: SITE_NAME,
  openGraph: { title: `${SITE_NAME}: The Deep Manchester Knowledge Graph`, description: SITE_DESCRIPTION, type: "website", url: PUBLIC_SITE_URL, siteName: SITE_NAME },
  twitter: { card: "summary", title: SITE_NAME, description: SITE_DESCRIPTION },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { colorScheme: "dark", themeColor: "#0b0f17" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Carried for consistency with the other script elements, NOT because CSP
  // requires it. Measured in real Chrome against a fixture serving
  // script-src 'self' 'nonce-…' 'strict-dynamic': an un-nonced
  // application/ld+json block stays in the DOM, parses, and logs nothing, while
  // an un-nonced inline <script> beside it is refused. A data block is never
  // executed, so script-src never applies to it. An earlier version of this
  // comment claimed the block was being refused on every route. That was wrong.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" className={`${ui.variable} ${mono.variable} ${display.variable}`}>
      <body>
        {/* Site-wide WebSite + Organization structured data: a stable, machine-readable
            identity for AI answer engines to attribute and link back to. */}
        <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: jsonLdScript(siteJsonLd()) }} />
        {/* The shell renders here so every public route carries it. It was
            previously inline in page.tsx, so node, search and category pages had
            no navigation and no footer. */}
        <a className="oa-skip-link" href="#main-content">Skip to content</a>
        <SiteHeader />
        <main id="main-content">{children}</main>
        {/* Suspended because the footer awaits a database count and the layout
            renders on every route. Without this, /login and /contribute - which
            need no data of their own - would block on that query, and on a hang
            would wait out the client's 8s timeout before rendering anything.
            The fallback is the same footer without the counts, which is exactly
            what SiteFooter renders when the query returns nothing. */}
        <Suspense fallback={<footer className="oa-foot" />}>
          <SiteFooter />
        </Suspense>
      </body>
    </html>
  );
}
