export const SITE_NAME = "Manchester Mark Two";
export const SITE_DESCRIPTION =
  "An open, public knowledge graph of everything that makes Greater Manchester great — collected in public, by the public.";
export const PUBLIC_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://mani.manchesteraiguild.com";

export function publicUrl(path = "/"): string {
  return new URL(path, PUBLIC_SITE_URL).toString();
}
