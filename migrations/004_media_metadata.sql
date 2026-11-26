-- Reviewed media metadata. Media stays unavailable until an owner-approved
-- review marks it approved.
alter table entities add column if not exists media_url text;
alter table entities add column if not exists media_caption text;
alter table entities add column if not exists media_alt text;
alter table entities add column if not exists media_description text;
alter table entities add column if not exists media_tags text[];
alter table entities add column if not exists media_rights text;
alter table entities add column if not exists media_license text;
alter table entities add column if not exists media_attribution text;
alter table entities add column if not exists media_state text not null default 'unavailable';

alter table entities drop constraint if exists entities_media_state_chk;
alter table entities add constraint entities_media_state_chk
  check (media_state in ('unavailable', 'quarantined', 'approved'));

create index if not exists entities_media_state_idx on entities(media_state)
  where type = 'media' and superseded_at is null;
