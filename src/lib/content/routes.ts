import { CATEGORIES } from "@/lib/http/validation";

export type Category = (typeof CATEGORIES)[number];

export const CONTENT_PAGE_SIZE = 24;

export function slugifySegment(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function categorySlug(category: Category): string {
  return slugifySegment(category);
}

export function categoryFromSlug(slug: string): Category | undefined {
  return CATEGORIES.find((category) => categorySlug(category) === slug);
}

export function pageNumber(value: string | undefined): number {
  const parsed = Number(value ?? "1");
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

export function pageOffset(page: number, pageSize = CONTENT_PAGE_SIZE): number {
  return (page - 1) * pageSize;
}

export function publicPath(kind: "node" | "category", value: string): string {
  return `/${kind}/${kind === "category" ? categorySlug(value as Category) : encodeURIComponent(value)}`;
}
