import type { Metadata } from "next";

export const SITE_NAME = "Manchester Mark Two";
export const SITE_DESCRIPTION =
  "An open, public knowledge graph of everything that makes Greater Manchester great, collected in public, by the public.";
export const PUBLIC_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://mani.oviscale.com";

export function publicUrl(path = "/"): string {
  return new URL(path, PUBLIC_SITE_URL).toString();
}

/**
 * The metadata a single HTML route needs to canonicalise itself AND preview as
 * itself when the link is pasted somewhere.
 *
 * It exists because the three are easy to get separately wrong and were:
 * six routes inherited the homepage's og:url and og:title; giving each its own
 * `openGraph` then REPLACED the layout's object and dropped og:site_name,
 * because Next does not merge the two; and `twitter:*` is a different tag set
 * again, so it still named the site rather than the page. One call now.
 */
export function routeMetadata(opts: {
  path: string;
  title: string;
  description?: string;
  type?: "website" | "article";
}): Pick<Metadata, "title" | "description" | "alternates" | "openGraph" | "twitter"> {
  const { path, title, description, type = "website" } = opts;
  return {
    title,
    ...(description ? { description } : {}),
    alternates: { canonical: path },
    // siteName is restated deliberately: a page-level openGraph replaces the
    // layout's whole object rather than merging into it.
    openGraph: { type, url: publicUrl(path), title, siteName: SITE_NAME, ...(description ? { description } : {}) },
    twitter: { card: "summary", title, ...(description ? { description } : {}) },
  };
}
