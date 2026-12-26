-- Manchester knowledge graph — core schema.
-- Bitemporal and append-only: corrections close-and-link, nothing is overwritten.
-- Typed, reified edges carry their own relationship label, confidence and source.

create table if not exists contributors (
  id            text primary key,                 -- opaque public id, e.g. mk2:contrib/8f21a
  display_name  text,                             -- shown in public; null = anonymous
  created_at    timestamptz not null default now()
  -- a contributor's private contact route is held in a separate restricted store,
  -- never in this table, per the archive's anonymity-vs-contactability rule.
);

create table if not exists entities (
  id               bigserial primary key,
  slug             text not null unique,
  label            text not null,
  type             text not null,                 -- place|person|org|music|work|event|media
  category         text not null,                 -- one of the twenty-two categories
  community        text,                          -- cluster/hub key that drives the graph layout
  -- the five shared properties, on every entry
  content_location text,                          -- a place id (ONS/Wikidata) or name
  temporal_from    int,                           -- year the fact was true from
  temporal_to      int,                           -- year true to (nullable)
  source           text,                          -- isBasedOn / provenance
  contributor_id   text references contributors(id),
  -- transaction time + provenance (bitemporal half 2)
  recorded_at      timestamptz not null default now(),
  superseded_at    timestamptz,                   -- set when a correction supersedes this row
  supersedes       bigint references entities(id),-- the row this one corrects (close-and-link)
  origin_tag       text not null,                 -- traceability from the very first entry
  status           text not null default 'published',
  constraint entities_type_chk   check (type in ('place','person','org','music','work','event','media')),
  constraint entities_status_chk check (status in ('published','pending','removed')),
  constraint entities_temporal_chk check (temporal_to is null or temporal_from is null or temporal_to >= temporal_from)
);
create index if not exists entities_type_idx      on entities(type);
create index if not exists entities_community_idx on entities(community);
create index if not exists entities_category_idx  on entities(category);
-- "current" rows are those not yet superseded; most reads filter on this.
create index if not exists entities_current_idx   on entities(id) where superseded_at is null;

create table if not exists edges (
  id            bigserial primary key,
  src           bigint not null references entities(id),
  dst           bigint not null references entities(id),
  rel           text   not null,                  -- relationship label, e.g. 'played at'
  confidence    real   not null default 1.0,      -- reified edge attribute
  source        text,                             -- reified: where this join came from
  recorded_at   timestamptz not null default now(),
  superseded_at timestamptz,
  constraint edges_distinct_chk check (src <> dst),
  constraint edges_conf_chk     check (confidence >= 0 and confidence <= 1)
);
create index if not exists edges_src_idx on edges(src) where superseded_at is null;
create index if not exists edges_dst_idx on edges(dst) where superseded_at is null;

-- Append-only moderation / provenance ledger. Never updated or deleted.
create table if not exists decision_ledger (
  id        bigserial primary key,
  entity_id bigint references entities(id),
  action    text not null,                        -- submitted|published|corrected|removed|appealed
  reason    text,
  actor     text,
  at        timestamptz not null default now()
);
create index if not exists ledger_entity_idx on decision_ledger(entity_id);
