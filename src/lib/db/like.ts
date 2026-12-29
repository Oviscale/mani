/**
 * ILIKE reads % as "any run of characters" and _ as "any single character", so
 * an unescaped search term decides what the pattern means rather than what it
 * matches. On production at 78151d7, /search?q=% matched every published entity
 * and /api/graph?q=% returned all 270 nodes.
 *
 * The backslash is escaped FIRST: escaping % before \\ would leave the
 * backslash this function adds free to be read as the escape of a wildcard the
 * user supplied.
 *
 * Every statement that binds the result must declare the escape character, or
 * Postgres uses its own default and the backslashes become literal text. Use
 * LIKE_ESCAPE_SQL so the two cannot drift apart.
 */
export function escapeLikeTerm(term: string): string {
  return term.replace(/\\/g, "\\\\").replace(/[%_]/g, (char) => `\\${char}`);
}

/** The clause every ILIKE bound to an escaped pattern must carry. */
export const LIKE_ESCAPE_SQL = "escape '\\'";

/** Wraps an escaped term in the two wildcards a contains-search needs. */
export function containsPattern(term: string): string {
  return `%${escapeLikeTerm(term)}%`;
}
