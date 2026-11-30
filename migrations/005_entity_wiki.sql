-- Hydrated wiki content for an entry: a written summary, print/online references,
-- and an approved image gallery. Additive and nullable, following the 004 media
-- pattern — no existing row or column is altered, so it is forward-only and safe.
-- Data remains CC BY-SA 4.0; references_json and gallery are JSONB arrays whose
-- element shape is validated in application code before any write.
alter table entities add column if not exists summary text;
alter table entities add column if not exists references_json jsonb;
alter table entities add column if not exists gallery jsonb;
alter table entities add column if not exists hydrated_at timestamptz;

-- A written summary must stay a summary, not an unbounded blob.
alter table entities drop constraint if exists entities_summary_len_chk;
alter table entities add constraint entities_summary_len_chk
  check (summary is null or char_length(summary) <= 20000);

-- references_json and gallery, when present, must be JSON arrays.
alter table entities drop constraint if exists entities_references_arr_chk;
alter table entities add constraint entities_references_arr_chk
  check (references_json is null or jsonb_typeof(references_json) = 'array');
alter table entities drop constraint if exists entities_gallery_arr_chk;
alter table entities add constraint entities_gallery_arr_chk
  check (gallery is null or jsonb_typeof(gallery) = 'array');

-- "hydrated" current rows are the ones carrying written content.
create index if not exists entities_hydrated_idx on entities(hydrated_at)
  where superseded_at is null;
