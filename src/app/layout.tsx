import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const ui = Hanken_Grotesk({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-ui", display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: {
    default: "Manchester — an open knowledge graph",
    template: "%s · Manchester",
  },
  description:
    "An open, public knowledge graph of Greater Manchester — places, people, makers and moments, connected and open for anyone to add to. Run by the Manchester AI Guild, delivered by Oviscale.",
  applicationName: "Manchester knowledge graph",
  openGraph: {
    title: "Manchester — an open knowledge graph",
    description: "Places, people, makers and moments across Greater Manchester, connected as one graph.",
    type: "website",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { colorScheme: "dark", themeColor: "#0b0f17" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${ui.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
