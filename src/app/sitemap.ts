import type { MetadataRoute } from "next";
import { fetchPublishedSlugs } from "@/lib/db/content-repo";
import { categorySlug } from "@/lib/content/routes";
import { CATEGORIES } from "@/lib/http/validation";
import { publicUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entities = await fetchPublishedSlugs();
  return [
    { url: publicUrl("/"), changeFrequency: "daily", priority: 1 },
    { url: publicUrl("/llms.txt"), changeFrequency: "weekly", priority: 0.8 },
    // The browse routes and all twenty-two category pages. They were absent, so a
    // crawler that did not happen to follow a homepage link never reached them,
    // and every category index was invisible in search.
    { url: publicUrl("/explore"), changeFrequency: "daily", priority: 0.9 },
    { url: publicUrl("/contribute"), changeFrequency: "monthly", priority: 0.6 },
    ...CATEGORIES.map((category) => ({ url: publicUrl(`/category/${categorySlug(category)}`), changeFrequency: "daily" as const, priority: 0.8 })),
    ...entities.map((entity) => ({ url: publicUrl(`/node/${encodeURIComponent(entity.slug)}`), lastModified: new Date(entity.recorded_at), changeFrequency: "weekly" as const, priority: 0.7 })),
  ];
}
