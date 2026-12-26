import { z } from "zod";

export const CATEGORIES = [
  "Manchester AI & Technology",
  "Words & Phrases",
  "Books",
  "Academia",
  "Research Papers",
  "Why You Love Manchester",
  "Businesses",
  "Community Groups",
  "Political & Community Leaders",
  "Picture Archive",
  "Music",
  "Art",
  "Football",
  "Sport",
  "Engineering",
  "Fashion",
  "Film",
  "Theatre",
  "Food & Drink",
  "Faith & Worship",
  "Migration & Settlement",
  "Owt Else",
] as const;

/** The entity types the graph stores (matches the entities_type_chk constraint). */
export const TYPES = ["place", "person", "org", "music", "work", "event", "media"] as const;

/** Maximum field lengths for a public submission. Shared with the sanitiser so they cannot drift apart. */
export const LIMITS = {
  name: 200,
  where: 200,
  when: 40,
  source: 500,
  contributorName: 120,
  note: 500,
} as const;

/** A public submission: the structured fields the archive needs, plus an optional type and note. */
export const submissionSchema = z
  .object({
    category: z.enum(CATEGORIES),
    type: z.enum(TYPES).optional(),
    name: z.string().trim().min(1).max(LIMITS.name),
    where: z.string().trim().min(1).max(LIMITS.where),
    when: z.string().trim().min(1).max(LIMITS.when),
    source: z.string().trim().min(1).max(LIMITS.source),
    contributorName: z.string().trim().max(LIMITS.contributorName).optional(),
    note: z.string().trim().max(LIMITS.note).optional(),
  })
  .strict();

export type Submission = z.infer<typeof submissionSchema>;

/** Query params for the read graph endpoint. */
export const graphQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    limit: z.coerce.number().int().min(1).max(5000).optional(),
  })
  .strict();
