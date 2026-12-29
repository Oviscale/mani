-- Makes the spec's close-and-link correction model REPRESENTABLE, and stops
-- enrichment being recorded as a correction.
--
-- spec/SPECIFICATION.md section 7: "A correction closes the old version and links
-- the new one to it - nothing is overwritten... This must be bitemporal from the
-- start; it is near-impossible to retrofit across millions of entries."
--
-- 001_init.sql gave entities `superseded_at` and `supersedes` for exactly that,
-- and then declared `slug text not null unique`. A global unique on slug means the
-- closed version and its replacement cannot both exist, because they share a slug.
-- Close-and-link was therefore impossible to perform, and every write path updates
-- the current row in place instead.
--
-- History HAS been lost, and this migration cannot bring it back. The 967
-- decision_ledger rows all carry action='corrected'; their reasons split as
-- 753 "hydrated: N refs, M image(s)", 125 "image added: <licence>", 71 "text
-- hydrated", 2 "alt text clarified to accurate English" - and 16
-- "relabelled placeholder to real landmark: <name>", written by actor
-- `mani:relabel` on 1 December 2026 at 15:30, against entity ids 63-78
-- (slugs photograph-no-1001 .. 1016).
--
-- Those 16 changed `label`, a core fact, IN PLACE. The placeholder labels they
-- replaced survive nowhere: there is no closed version holding them, because the
-- global unique on slug made one impossible. That is a real loss of 16 facts, and
-- it is exactly the loss section 7 exists to prevent. Nor is hydration purely
-- additive: all 270 entities were text-hydrated more than once, and
-- src/lib/db/hydrate-statement.ts overwrites summary, references_json and gallery
-- unconditionally - entity 22's reference list went from 2 to 15 across six runs,
-- and the intermediate lists are gone too.
--
-- An earlier draft of this comment claimed the opposite, on a sample of reasons
-- rather than a count of them. The count is above.
--
-- No `mani:relabel` writer exists anywhere in this repository: grep finds the
-- string only in this file. At least one write path is not in the tree, and
-- trigger 5 below will refuse it the next time it runs. That is the intended
-- outcome - an out-of-tree script must not be able to rewrite a core fact - but
-- it is a behaviour change for whoever owns that script.
--
-- The 967 rows stay as they are: 002_ledger_immutable.sql blocks every UPDATE on
-- decision_ledger, correctly.
--
-- AN APPLIED MIGRATION IS SEALED, COMMENTS INCLUDED. scripts/migrate.ts checksums
-- the whole file, so editing one after it has run blocks every later migration -
-- including this one. It happened: commit 27dcc7d on 26 December changed a single
-- comment in 001_init.sql from "one of the twenty categories" to "twenty-two", and
-- `npm run migrate` then refused with a checksum mismatch. The executable DDL was
-- byte-identical (verified against blob d9cdcc9 with comments and whitespace
-- stripped, 2083 characters either side); only the comment moved. It has been put
-- back, so 001's comment now understates the count on purpose.
--
-- There ARE twenty-two categories since 26 December. The live list, and the slot
-- count the palette derives from it, are in src/lib/graph/palette.ts, which is
-- where a reader should look - not in a sealed file that cannot be corrected.

-- 1. A slug identifies one CURRENT entry, not one row for all time.
-- A bare DROP, not `if exists`: under `if exists` a constraint named anything else
-- leaves the global unique in place while the migration reports success, and
-- scripts/migrate.ts then records 008 as applied and its checksum lock forbids
-- editing this file afterwards. Verified in pg_constraint that the name is exactly
-- this. The file is not re-runnable anyway - `add constraint` below sees to that.
alter table entities drop constraint entities_slug_key;
create unique index if not exists entities_slug_current_idx
  on entities(slug) where superseded_at is null;

-- 2. A version cannot correct itself, and two versions cannot both claim to correct
--    the same predecessor - that would fork the lineage and leave "the current
--    version of this slug" undefined for as-of-time reads.
alter table entities
  add constraint entities_supersedes_not_self_chk check (supersedes is distinct from id);
create unique index if not exists entities_supersedes_once_idx
  on entities(supersedes) where supersedes is not null;

-- 3. The vocabulary, enforced. 'hydrated' is new: enrichment has its own action
--    now, so a genuine correction is findable among 967 rows that are not one.
--
--    'rejected' is here because the CODE writes it, not because 001_init.sql listed
--    it - that comment says "submitted|published|corrected|removed|appealed" and is
--    WRONG. src/lib/db/moderation-repo.ts:34 types the ledger action as
--    "published" | "rejected" | "removed" | "appealed", and line 49 returns
--    ledgerAction: "rejected" when a moderator rejects a submission. A constraint
--    built from the comment would have validated against the 967 existing rows,
--    passed every test, and then failed the first rejection a moderator made -
--    taking the moderation queue down. entities_status_chk already accepts
--    'rejected'; only the comment never caught up.
--
--    tests/unit/ledger-action-vocabulary.test.ts derives the list from that union
--    and from every literal in the write paths, so the two cannot drift again.
alter table decision_ledger
  add constraint decision_ledger_action_chk
  check (action in ('submitted','published','corrected','removed','appealed','rejected','hydrated'));

-- 4. A closed version is frozen - every column of it, not just superseded_at.
--
--    An earlier draft refused only a change to superseded_at, on the reasoning that
--    reopening a closed row was the overwrite to stop. It is not the only one. A
--    closed version IS the history that section 7 promises; rewriting its summary,
--    its status, its community or its facts destroys exactly what the close was
--    performed to keep, and leaves the ledger pointing at a row that no longer says
--    what it said. Nothing in the tree updates a closed row: hydrate-statement.ts
--    and hydrate-text.mjs both filter `superseded_at is null`, hydrate-image.ts does
--    too, and moderation-repo.ts reaches its UPDATE only through a
--    `select ... where superseded_at is null for update` that locks the row first.
create or replace function entities_closed_version_is_frozen()
returns trigger
language plpgsql
as $$
begin
  if old.superseded_at is not null then
    raise exception
      'entities row % was closed at % and is history: it cannot be changed. Correct the CURRENT version instead (spec section 7).',
      old.id, old.superseded_at;
  end if;
  return new;
end;
$$;

drop trigger if exists entities_superseded_at_final on entities;
drop trigger if exists entities_closed_frozen on entities;
create trigger entities_closed_frozen
  before update on entities
  for each row execute function entities_closed_version_is_frozen();

-- 5. The core five-property identity of an entry may not change in place. This is
--    the half of "nothing is overwritten" that a schema can actually hold: an edit
--    to what an entry IS must go through close-and-link, while filling in an empty
--    summary, a reference list or a reviewed image is append-content and stays an
--    in-place UPDATE (scripts/hydrate.ts says so in its own header), as does a
--    moderation status change, whose audit trail is the ledger row beside it.
--
--    `community` and `contributor_id` were added on the second pass. Both were
--    measured mutable in place while the code already treated them as core:
--    `community` is in CORRECTABLE_COLUMNS in src/lib/db/correction-repo.ts, and
--    tests/unit/correction-columns.test.ts calls `contributor_id` "the provenance
--    the archive is built on" while refusing to let a correction touch it. A column
--    that is too important to correct is too important to overwrite.
create or replace function entities_core_facts_are_immutable()
returns trigger
language plpgsql
as $$
begin
  -- No exemption for the UPDATE that closes a row. An earlier draft returned early
  -- there, on the reasoning that closing is part of a correction - which let ONE
  -- statement close a version and rewrite its label at the same time, overwriting
  -- the very history the close was meant to preserve. `superseded_at` is not in the
  -- list below, so closing needs no exemption to be allowed.
  if new.slug             is distinct from old.slug
     or new.label         is distinct from old.label
     or new.type          is distinct from old.type
     or new.category      is distinct from old.category
     or new.content_location is distinct from old.content_location
     or new.temporal_from is distinct from old.temporal_from
     or new.temporal_to   is distinct from old.temporal_to
     or new.source        is distinct from old.source
     or new.community     is distinct from old.community
     or new.contributor_id is distinct from old.contributor_id
     or new.origin_tag    is distinct from old.origin_tag
     or new.supersedes    is distinct from old.supersedes
     or new.recorded_at   is distinct from old.recorded_at then
    raise exception
      'entities row % : a core fact cannot be changed in place. Close this version and insert its replacement (spec section 7).',
      old.id;
  end if;
  return new;
end;
$$;

drop trigger if exists entities_core_facts_immutable on entities;
create trigger entities_core_facts_immutable
  before update on entities
  for each row execute function entities_core_facts_are_immutable();

-- 6. A new version is well formed: never born closed, never unlinked onto a slug
--    that already exists, and never carried onto a different slug.
--
--    A lineage stays on one slug. `entities_supersedes_once_idx` above stops two
--    rows claiming the same predecessor; this stops the other fork, where a row
--    supersedes a predecessor carrying a DIFFERENT slug. That would make
--    `entities_slug_current_idx` meaningless as a lineage boundary: the old slug
--    would have no current row and the new slug two linked ones, and an as-of-time
--    read ("what did mani say about X in 2026?") could not answer for either.
--    A slug change is a new entry plus a removal, not a correction - which is why
--    slug is not in CORRECTABLE_COLUMNS in src/lib/db/correction-repo.ts.
create or replace function entities_new_version_is_well_formed()
returns trigger
language plpgsql
as $$
declare
  prev_slug text;
  existing bigint;
begin
  -- A row is never BORN closed. Without this, a forged row carrying
  -- `supersedes = <the current id>, superseded_at = now()` is accepted, claims the
  -- current version as its predecessor, and then blocks every real correction of
  -- that slug on entities_supersedes_once_idx forever - unrepairable, because part
  -- 4 freezes it and part 8 forbids deleting it. The same hole admits a fabricated
  -- past version dated 2001. Both were measured on a clone before this branch.
  if new.superseded_at is not null then
    raise exception
      'entities: a version is not born closed. Insert it as current, then close it when it is corrected (spec section 7).';
  end if;

  -- An insert onto a slug that already has a version MUST link to it. This is the
  -- half of close-and-link that the indexes alone never enforced: closing the
  -- current row and inserting an unlinked replacement was accepted, and measured to
  -- take the live edge count from 273 to 189 while leaving the new version with no
  -- relations, no content and no ledger trail. With this branch, and with part 10
  -- below, close-and-link is the only shape that commits.
  if new.supersedes is null then
    -- The exact state an unlinked replacement walks into: this slug has a CLOSED
    -- version and nothing current. Narrowed twice, each time because a wider rule
    -- broke something real and the harness caught it.
    --
    -- "Any version exists" broke every seed re-run: a BEFORE INSERT trigger runs
    -- before ON CONFLICT can turn a duplicate into a no-op, so an idempotent upsert
    -- was refused outright. "A closed version exists" broke a seed re-run against a
    -- CORRECTED slug, which has both. Where a current version exists,
    -- entities_slug_current_idx already refuses an unlinked insert and an upsert
    -- resolves against that index as intended - so the only case left for this
    -- branch is the one it was written for.
    execute format(
      'select id from %1$I.entities e
        where e.slug = $1 and e.superseded_at is not null
          and not exists (select 1 from %1$I.entities c
                           where c.slug = $1 and c.superseded_at is null)
        limit 1',
      tg_table_schema)
      into existing using new.slug;
    if existing is not null then
      raise exception
        'entities: slug % was closed at row % with no replacement. An insert onto it must set supersedes (spec section 7).',
        new.slug, existing;
    end if;
    return new;
  end if;

  -- Qualified by the trigger's OWN table schema, not by search_path. A plpgsql
  -- function resolves an unqualified name against the caller's search_path at
  -- execution time, so a bare `from entities` here would read whichever entities
  -- table the caller happened to be pointed at - the wrong one under a test schema,
  -- and a privilege-escalation shape in production.
  execute format('select slug from %I.entities where id = $1', tg_table_schema)
    into prev_slug using new.supersedes;
  if prev_slug is null then
    raise exception 'entities: supersedes % does not exist', new.supersedes;
  end if;
  if prev_slug is distinct from new.slug then
    raise exception
      'entities: a correction keeps the slug. Row supersedes % (slug %) but claims slug %.',
      new.supersedes, prev_slug, new.slug;
  end if;
  return new;
end;
$$;

drop trigger if exists entities_lineage_slug on entities;
drop trigger if exists entities_well_formed on entities;
create trigger entities_well_formed
  before insert on entities
  for each row execute function entities_new_version_is_well_formed();

-- 7. A version cannot be closed before it was recorded. Nulls pass, as they must:
--    every one of the 270 current rows has superseded_at null, so this validates
--    clean. It catches a back-dated close, which would reorder the lineage and make
--    "the version current at time T" ambiguous.
alter table entities
  add constraint entities_closed_after_recorded_chk
  check (superseded_at is null or superseded_at >= recorded_at);

-- 8. An entry is never deleted, only closed or removed.
--    The FK from decision_ledger and from edges already refuses a DELETE for any
--    row either table references, which is most of them - but "most" is not the
--    promise. 002_ledger_immutable.sql makes the ledger append-only by trigger for
--    the same reason, and this is the entities half of it. `status = 'removed'` is
--    how an entry leaves the public site (entities_status_chk, 001_init.sql);
--    nothing in the tree issues a DELETE against this table.
create or replace function entities_are_never_deleted()
returns trigger
language plpgsql
as $$
begin
  raise exception
    'entities is append-only: row % cannot be deleted. Set status = ''removed'', or close it and link a replacement (spec section 7).',
    old.id;
end;
$$;

drop trigger if exists entities_no_delete on entities;
create trigger entities_no_delete
  before delete on entities
  for each row execute function entities_are_never_deleted();

-- 9. An edge connects two CURRENT versions.
--
--    Found by probing a concurrency claim rather than reasoning about it. A review
--    predicted that a writer adding an edge to the old entity between REPOINT_EDGES
--    and CLOSE_OLD_EDGES would have that edge closed without ever being copied. It
--    cannot: edges.src and edges.dst are foreign keys to entities(id), so the insert
--    takes FOR KEY SHARE on the referenced row, which conflicts with the FOR UPDATE
--    that applyCorrection's first statement already holds. Measured with two real
--    connections: the writer BLOCKS for the whole window, and no edge is closed
--    without being copied.
--
--    What the probe did find is the state afterwards. The blocked writer unblocks
--    when the correction commits and then inserts its edge against the id it was
--    given - which is now the CLOSED version. src/lib/graph/shape.ts:146 keeps only
--    edges whose BOTH endpoints are in the current published set, so that relation
--    is dropped from the payload with no error anywhere: the writer believes it
--    added a relation and the graph never shows one. Refuse it at the point of
--    insert instead, where the writer can see it.
--
--    Existing rows are not revalidated; all 273 live edges join two current rows,
--    and the migration adds no constraint that could fail against them.
create or replace function edges_join_current_versions()
returns trigger
language plpgsql
as $$
declare
  stale bigint;
begin
  -- `for key share`, and it is load-bearing. Measured under READ COMMITTED on this
  -- Postgres: a plain SELECT here read the entity as it stood when the INSERT began,
  -- not as it stood when the trigger ran. Whether that is snapshot reuse inside the
  -- function or something else about this plan, the behaviour is what was observed
  -- and the comment claims no more than that. A
  -- writer that blocked on the foreign key's own key-share lock while a correction
  -- closed the row therefore saw it as still current, and the trigger passed it:
  -- measured, with two connections, before this word was added. A locking read
  -- follows the update chain to the latest committed version. It is also the lock
  -- the foreign key takes a moment later, so it adds no new contention.
  --
  -- Two statements, not one. Folding the filter into the locking read -
  -- `where ... and superseded_at is not null ... for key share` - scans under the
  -- stale snapshot, finds no row to lock, and so never follows the chain at all.
  -- That variant was written, measured, and failed the same probe the two-step
  -- passes. The unconditional lock has to come first.
  execute format(
    'select id from %I.entities where id in ($1, $2) for key share',
    tg_table_schema)
    into stale using new.src, new.dst;
  execute format(
    'select id from %I.entities where id in ($1, $2) and superseded_at is not null limit 1',
    tg_table_schema)
    into stale using new.src, new.dst;
  if stale is not null then
    raise exception
      'edges: entity % is a closed version, not the current one. Re-read the current id for this slug (spec section 7).',
      stale;
  end if;
  return new;
end;
$$;

drop trigger if exists edges_current_endpoints on edges;
create trigger edges_current_endpoints
  before insert on edges
  for each row execute function edges_join_current_versions();

-- 10. A closed version must have a replacement, checked at COMMIT.
--
--     Part 6 makes a replacement link to its predecessor. This is the other half:
--     it stops a version being closed and simply left with nothing in its place.
--     That was measured to be as damaging as an unlinked insert - closing the
--     `manchester` hub alone drops its 84 relations out of the graph payload,
--     because src/lib/graph/shape.ts keeps only edges whose BOTH endpoints are in
--     the current published set, and the slug then has no current version at all.
--
--     A deferred CONSTRAINT trigger, because the replacement is inserted after the
--     close. applyCorrection does both in one transaction, so it passes; a bare
--     `update entities set superseded_at = now()` in its own transaction fails at
--     commit, which is the point. An entry that should leave the public site is set
--     to status = 'removed' instead (entities_status_chk, 001_init.sql).
create or replace function entities_closed_version_has_successor()
returns trigger
language plpgsql
as $$
declare
  successors int;
begin
  if new.superseded_at is null then
    return null;
  end if;
  execute format('select count(*)::int from %I.entities where supersedes = $1', tg_table_schema)
    into successors using new.id;
  if successors = 0 then
    raise exception
      'entities row % was closed with no replacement. A correction closes AND links (spec section 7); to withdraw an entry set status = ''removed''.',
      new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists entities_close_needs_successor on entities;
create constraint trigger entities_close_needs_successor
  after update on entities
  deferrable initially deferred
  for each row execute function entities_closed_version_has_successor();

-- 11. Edges carry the same promise as entities, because they are versioned the same
--     way and carry their own reified attributes.
--
--     Part 9 held only at INSERT. Measured after a correction, all of these were
--     still allowed: repointing a live edge's `dst` at a closed version, clearing
--     `superseded_at` on the 84 edges the correction had just closed (reopening
--     them and leaving 86 live edge-ends on a closed row), rewriting `rel` and
--     `confidence` in place, and deleting the hub's 171 edges outright. So
--     "a correction loses nothing, not an edge" was true only for code that went
--     through applyCorrection, and nothing made that the only route.
create or replace function edges_are_append_only()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'edges is append-only: row % cannot be deleted. Close it instead.', old.id;
  end if;
  if old.superseded_at is not null then
    raise exception 'edges row % was closed at % and is history: it cannot be changed.',
      old.id, old.superseded_at;
  end if;
  if new.src is distinct from old.src
     or new.dst is distinct from old.dst
     or new.rel is distinct from old.rel
     or new.confidence is distinct from old.confidence
     or new.source is distinct from old.source
     or new.recorded_at is distinct from old.recorded_at then
    raise exception
      'edges row % : a relation cannot be changed in place. Close it and insert the corrected edge.',
      old.id;
  end if;
  return new;
end;
$$;

drop trigger if exists edges_append_only on edges;
create trigger edges_append_only
  before update or delete on edges
  for each row execute function edges_are_append_only();

-- 12. Neither table can be emptied. 002_ledger_immutable.sql does this for the
--     ledger; without it here, the whole archive is one statement away from gone,
--     and TRUNCATE fires no row trigger at all.
create or replace function mani_table_is_never_truncated()
returns trigger
language plpgsql
as $$
begin
  raise exception '% is append-only and cannot be truncated', tg_table_name;
end;
$$;

drop trigger if exists entities_no_truncate on entities;
create trigger entities_no_truncate
  before truncate on entities
  execute function mani_table_is_never_truncated();

drop trigger if exists edges_no_truncate on edges;
create trigger edges_no_truncate
  before truncate on edges
  execute function mani_table_is_never_truncated();
