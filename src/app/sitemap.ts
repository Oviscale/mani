import type { MetadataRoute } from "next";
import { fetchPublishedSlugs } from "@/lib/db/content-repo";
import { publicUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entities = await fetchPublishedSlugs();
  return [
    { url: publicUrl("/"), changeFrequency: "daily", priority: 1 },
    { url: publicUrl("/llms.txt"), changeFrequency: "weekly", priority: 0.8 },
    ...entities.map((entity) => ({ url: publicUrl(`/node/${encodeURIComponent(entity.slug)}`), lastModified: new Date(entity.recorded_at), changeFrequency: "weekly" as const, priority: 0.7 })),
  ];
}
