/**
 * The shape a seed or import row has to take.
 *
 * scripts/seed-caribbean.ts declared its rows as
 * `[string, string, string, string][]` — a four-tuple whose fourth member was
 * the source URL. The type made "no source" unexpressible, so an author with no
 * page about a subject entered the nearest page that mentioned it. Hulme cites
 * the article about Moss Side; Ada Phillips cites the article about Kath Locke;
 * Locita Brandy, a person, cites the article about a carnival. The file's own
 * header claimed "Every entity is sourced (see the fourth column)".
 *
 * Two changes make that unwriteable rather than merely discouraged. The source
 * is optional, so absence is a state. And where it is present it carries its
 * relation to the subject, so a page that merely mentions an entity is recorded
 * as mentioning it rather than as being about it.
 *
 * A mention still counts as evidence — refusing it was a separate error — but it
 * cannot be presented as a page about the subject, and it cannot carry a high
 * evidence tier on its own.
 */

export type SourceRelation = "about" | "by" | "mentions";

export const SOURCE_RELATIONS: readonly SourceRelation[] = ["about", "by", "mentions"] as const;

export type SeedSource = {
  url: string;
  /** Set from the fetched page by the verifier, never asserted by the author. */
  relation: SourceRelation;
};

export type SeedEntity = {
  label: string;
  type: string;
  category: string;
  location?: string;
  /** Absent means no source was found. That is a recordable state, not an error. */
  source?: SeedSource;
};

export type SeedProblem = { label: string; problem: string };

function isRelation(value: unknown): value is SourceRelation {
  return typeof value === "string" && (SOURCE_RELATIONS as readonly string[]).includes(value);
}

/** Rejects a row that carries a URL without saying how it relates to the subject. */
export function seedProblem(entity: SeedEntity): string | null {
  if (entity.label.trim().length === 0) return "label is empty";
  if (entity.source === undefined) return null;
  const { url, relation } = entity.source;
  if (!isRelation(relation)) return `relation must be one of ${SOURCE_RELATIONS.join(", ")}`;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "source url is not http(s)";
  } catch {
    return "source url is not a url";
  }
  return null;
}

/**
 * The rule that would have caught the original defect: one page can be `about`
 * at most one subject. A second row claiming the same page as `about` is
 * reported, not silently accepted — and not discarded either, since the page is
 * still real evidence. It is downgraded to `mentions`.
 */
export function resolveSharedSources(entities: readonly SeedEntity[]): {
  resolved: SeedEntity[];
  downgraded: SeedProblem[];
} {
  const aboutClaimedBy = new Map<string, string>();
  const downgraded: SeedProblem[] = [];
  const resolved = entities.map((entity) => {
    if (entity.source === undefined || entity.source.relation !== "about") return entity;
    const holder = aboutClaimedBy.get(entity.source.url);
    if (holder === undefined) {
      aboutClaimedBy.set(entity.source.url, entity.label);
      return entity;
    }
    downgraded.push({ label: entity.label, problem: `source is already the about-source of ${holder}` });
    return { ...entity, source: { ...entity.source, relation: "mentions" as const } };
  });
  return { resolved, downgraded };
}

export function validateSeed(entities: readonly SeedEntity[]): SeedProblem[] {
  return entities.flatMap((entity) => {
    const problem = seedProblem(entity);
    return problem === null ? [] : [{ label: entity.label, problem }];
  });
}
