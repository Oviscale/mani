# Migrations

`src/lib/db/migrations.ts` hashes each file whole and records the hash. **Editing
an applied migration breaks the next migrate run**, so a file that has already
been applied is never corrected in place. A correction to what a migration's own
comments claim belongs here instead.

## Applied

| File | Applied | Note |
|---|---|---|
| `001_init.sql` … `008_correction_close_and_link.sql` | yes | — |
| `009_media_dimensions.sql` | 2027-01-01 | **its header comment is wrong — see below** |

## Correction to `009_media_dimensions.sql`

The header of that file says:

> Wikimedia Commons never upscales a thumbnail

**That is false, and it was measured false at the wire on 1 January 2027.** A
request for a bucket width larger than the original returns a genuinely upscaled
file: a 149×302 original came back as a real 1920×3892 JPEG of 587,103 bytes, not
as the original. The earlier 400-series responses that appeared to prove Commons
refuses an upscale were requests for *non-bucket* widths, which Commons rejects
for an unrelated reason.

Two consequences, both already in the code:

- `clampWidths` (`src/lib/media/`) offers the largest **bucket** that fits inside
  the original, because the URL builder snaps a bare width UP to the next bucket.
  Capping a 149px original at `149` was still served as the 250px bucket. Commit
  `1a03f56` capped the bare width and its commit message was wrong; `6717e02` is
  the real fix.
- The columns the migration adds are what let `src/lib/media/hero-fit.ts` show an
  image whole instead of stretching it, which is unaffected by the false claim.

Everything else in that header — both columns nullable, the 2× threshold, the
59-of-203 measurement — still holds.

## Correction to what hydration writes into those columns

`buildHydrateStatement` originally named `media_width`/`media_height` only when
the incoming lead image carried a resolved size, so that an UPDATE could not erase
a size the backfill had resolved. That left a replacement image's row holding the
**previous** image's dimensions behind a new `media_url` — a confident wrong answer
where the honest one is "unknown". Since 1 January 2027 both columns are nulled if
and only if the stored url differs from the one being written:

```sql
media_width = case when entities.media_url is distinct from $n then null else entities.media_width end
```

**Both writers do this**, which was not true when the rule was first written. An
adversarial review on the same day found `IMAGE_SQL` in
`src/lib/content/hydrate-write.ts` — the statement `scripts/hydrate-image.ts
--apply --replace` runs — carried the identical defect: it replaced `media_url`
and never named either dimension column. `ImageRow` has no size at all, so on that
path the size is always unresolved and the guard always applies.

Verified against the live database inside a rolled-back transaction, 6 of 6 across
both statements: same url keeps 750×540, a changed url clears both to null, a
resolved size still writes its own values. Re-runnable at
`scripts/control-media-dims-wire.mjs` (needs the database; deliberately not in
`npm test`, which is pinned offline). Pinned in
`tests/unit/hydrate-statement.test.ts` and `tests/unit/hydrate-write.test.ts`;
mutation round `scripts/mutate-hydrate-statement.mjs`, 11 mutants, 11 killed.
