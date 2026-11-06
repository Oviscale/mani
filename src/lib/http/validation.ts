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
  "Owt Else",
] as const;

/** A public submission: the five structured fields the archive needs. */
export const submissionSchema = z
  .object({
    category: z.enum(CATEGORIES),
    name: z.string().trim().min(1).max(200),
    where: z.string().trim().min(1).max(200),
    when: z.string().trim().min(1).max(40),
    source: z.string().trim().min(1).max(500),
    contributorName: z.string().trim().max(120).optional(),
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
