import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fetchCategoryPage } from "@/lib/db/content-repo";
import { categoryFromSlug, CONTENT_PAGE_SIZE, pageNumber, pageOffset } from "@/lib/content/routes";
import { routeMetadata } from "@/lib/site";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ page?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const category = categoryFromSlug(slug);
  if (!category) return { title: "Category not found" };
  return routeMetadata({ path: `/category/${slug}`, title: category });
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const category = categoryFromSlug(slug);
  if (!category) notFound();
  const page = pageNumber((await searchParams).page);
  const result = await fetchCategoryPage(category, CONTENT_PAGE_SIZE, pageOffset(page));
  const pageCount = Math.max(1, Math.ceil(result.total / CONTENT_PAGE_SIZE));

  return (
    <div className="oa-content-shell">
      <nav aria-label="Breadcrumb"><Link href="/">Manchester</Link> / {category}</nav>
      <h1>{category}</h1>
      <p>{result.total.toLocaleString("en-GB")} published entries.</p>
      <ul>{result.rows.map((entity) => <li key={entity.id}><Link href={`/node/${encodeURIComponent(entity.slug)}`}>{entity.label}</Link> <span>{entity.type}</span></li>)}</ul>
      <nav aria-label="Pagination">
        {page > 1 && <Link href={`/category/${slug}?page=${page - 1}`}>Previous</Link>}
        {page < pageCount && <Link href={`/category/${slug}?page=${page + 1}`}>Next</Link>}
      </nav>
    </div>
  );
}
