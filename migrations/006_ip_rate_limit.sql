-- Durable, global rate-limit counter for the public submit endpoint. One row per
-- (client IP, 10-minute window). Written by an atomic INSERT ... ON CONFLICT DO
-- UPDATE ... RETURNING, so concurrent requests are serialised without a transaction.
-- client_ip is text (not inet): clientIp() returns the literal "unknown" when no
-- forwarded-for header is present, which is not a valid inet. cnt is integer (not
-- smallint) so a flood cannot overflow the type. Forward-only and additive.
create table if not exists ip_rate_limit (
  client_ip    text        not null,
  window_start timestamptz not null,
  cnt          integer     not null default 0 check (cnt >= 0),
  primary key (client_ip, window_start)
);

-- Supports the opportunistic cleanup delete without scanning the table.
create index if not exists ip_rate_limit_window_start_idx on ip_rate_limit (window_start);
