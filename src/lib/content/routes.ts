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

/**
 * The search box's value, made safe to hand to the database.
 *
 * Two inputs returned a 500 in production. A NUL byte, because Postgres refuses
 * one in a text parameter. And a repeated parameter (?q=a&q=b), because Next
 * passes it as an array and the page called .trim() on it. Control characters
 * are removed, whitespace runs collapse to one space, and the first value of a
 * repeated parameter is the one used.
 */
export function searchTerm(value: string | readonly string[] | undefined): string {
  const first = typeof value === "string" ? value : value?.[0] ?? "";
  return first
    .replace(/[\t\n\r]+/g, " ")
    .replace(/\p{Cc}/gu, "")
    .trim()
    .slice(0, 100);
}
