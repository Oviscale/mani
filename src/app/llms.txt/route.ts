import { publicUrl, SITE_NAME } from "@/lib/site";

export function GET(): Response {
  const body = `# ${SITE_NAME}\n\n> The open, public knowledge graph of Greater Manchester.\n\n## Read the archive\n\n- [Home](${publicUrl("/")}) — start with the graph and its accessible list.\n- [Graph API](${publicUrl("/api/graph")}) — read-only current published nodes and typed edges.\n- [Sitemap](${publicUrl("/sitemap.xml")}) — stable URLs for published entries.\n\n## Attribution\n\nData is CC BY-SA 4.0. Reuse must attribute Manchester Mark Two and link to the permanent entry URL.\n`;
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
