import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Manchester Mark Two — The Deep Manchester Knowledge Graph",
    template: "%s · Manchester Mark Two",
  },
  description:
    "An open, public knowledge graph of everything that makes Greater Manchester great — collected in public, by the public. Run by the Manchester AI Guild, delivered by Oviscale.",
  applicationName: "Manchester Mark Two",
  openGraph: {
    title: "Manchester Mark Two — The Deep Manchester Knowledge Graph",
    description:
      "An open, public knowledge graph of everything that makes Greater Manchester great.",
    type: "website",
  },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
