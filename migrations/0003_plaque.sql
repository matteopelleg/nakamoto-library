create table if not exists plaque_bids (
  id text primary key,
  name text not null,
  sats integer not null,
  verify_url text not null,
  invoice text not null,
  settled boolean not null default false,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
