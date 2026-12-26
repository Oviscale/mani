import { CATEGORIES } from "@/lib/http/validation";

/**
 * One palette slot per category. The colours themselves live in globals.css as
 * --cat-N and .gw-cat-N, for N in 0..CATEGORY_SLOTS-1.
 *
 * This is kept in a pure module, separate from the graph component, so the
 * invariants below can be tested without loading sigma. Two of them were
 * surviving mutations before this module existed: leaving CATEGORY_SLOTS at 20
 * after a 21st category was added made the new category silently take slot 0's
 * colour, and no test noticed.
 */
export const CATEGORY_SLOTS = CATEGORIES.length;

/** Stable palette slot for a category. Unknown categories hash into the range. */
export function categorySlot(category: string): number {
  const known = (CATEGORIES as readonly string[]).indexOf(category);
  if (known >= 0) return known % CATEGORY_SLOTS;
  let hash = 0;
  for (let index = 0; index < category.length; index += 1) hash = (hash * 31 + category.charCodeAt(index)) >>> 0;
  return hash % CATEGORY_SLOTS;
}
