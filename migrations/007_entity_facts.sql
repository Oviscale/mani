-- The typed infobox for an entry: an ordered JSON array of
-- { label, value, as_of?, source_url? }. Additive and nullable, following the
-- 005 pattern, so it is forward-only and no existing row or column is altered.
--
-- Element shape is validated in application code (src/lib/content/node-facts.ts)
-- before any write and again before any render; a malformed row is dropped
-- rather than shown half-formed. The DB enforces only that the column is an
-- array and is bounded, which is what SQL can enforce honestly.
alter table entities add column if not exists facts jsonb;

-- facts, when present, must be a JSON array.
alter table entities drop constraint if exists entities_facts_arr_chk;
alter table entities add constraint entities_facts_arr_chk
  check (facts is null or jsonb_typeof(facts) = 'array');

-- An infobox is a short list. Anything longer is malformed data, not an infobox;
-- the renderer caps at 40 rows and this keeps the stored value in the same range.
alter table entities drop constraint if exists entities_facts_len_chk;
alter table entities add constraint entities_facts_len_chk
  check (facts is null or jsonb_array_length(facts) <= 40);

-- Entries carrying an infobox, among current rows.
create index if not exists entities_facts_idx on entities(hydrated_at)
  where superseded_at is null and facts is not null;
