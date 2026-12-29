import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Hanken_Grotesk, IBM_Plex_Mono, Fraunces } from "next/font/google";
import { PUBLIC_SITE_URL, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";
import { jsonLdScript, siteJsonLd } from "@/lib/graph/jsonld";
import { SiteHeader } from "@/app/_components/SiteHeader";
import { SiteFooter } from "@/app/_components/SiteFooter";
import "./globals.css";

const ui = Hanken_Grotesk({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-ui", display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "swap" });
const display = Fraunces({ subsets: ["latin"], weight: ["400", "600", "900"], style: ["normal", "italic"], variable: "--font-display", display: "swap" });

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
  // The site-wide CSP is nonce-based with 'strict-dynamic' and no 'unsafe-inline',
  // so a <script> rendered without the per-request nonce is refused. This block
  // shipped without one on every route: the WebSite + Organization identity that
  // answer engines read was being dropped site-wide while the page looked fine.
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
        <SiteFooter />
      </body>
    </html>
  );
}
