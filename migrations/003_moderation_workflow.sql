-- Stage 4 moderation state and reviewer workflow.
-- Current state is mutable; the decision_ledger remains the immutable history.

alter table entities drop constraint if exists entities_status_chk;
alter table entities add constraint entities_status_chk
  check (status in ('published','pending','rejected','removed'));

alter table entities add column if not exists moderation_reason text;
alter table entities add column if not exists moderation_actor text;
alter table entities add column if not exists moderated_at timestamptz;
alter table entities add column if not exists appeal_used_at timestamptz;

create index if not exists entities_moderation_queue_idx
  on entities(status, recorded_at) where superseded_at is null;
