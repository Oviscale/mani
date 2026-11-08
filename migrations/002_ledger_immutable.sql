-- Append-only enforcement for the moderation ledger.
-- decision_ledger (001_init.sql) is never updated or deleted. The database enforces it:
-- inserts pass through; every UPDATE, DELETE and TRUNCATE raises an exception.
-- Forward-only: no existing table or row is altered.

create or replace function decision_ledger_block_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'decision_ledger is append-only: % is not allowed', tg_op;
end;
$$;

create trigger decision_ledger_no_update
  before update on decision_ledger
  for each row execute function decision_ledger_block_mutation();

create trigger decision_ledger_no_delete
  before delete on decision_ledger
  for each row execute function decision_ledger_block_mutation();

create trigger decision_ledger_no_truncate
  before truncate on decision_ledger
  for each statement execute function decision_ledger_block_mutation();
