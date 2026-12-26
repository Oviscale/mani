import type { Metadata, Viewport } from "next";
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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${ui.variable} ${mono.variable} ${display.variable}`}>
      <body>
        {/* Site-wide WebSite + Organization structured data: a stable, machine-readable
            identity for AI answer engines to attribute and link back to. */}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(siteJsonLd()) }} />
        {/* The shell renders here so every public route carries it. It was
            previously inline in page.tsx, so node, search and category pages had
            no navigation and no footer. */}
        <a className="oa-skip-link" href="#main-content">Skip to content</a>
        <SiteHeader />
        <div id="main-content">{children}</div>
        <SiteFooter />
      </body>
    </html>
  );
}
