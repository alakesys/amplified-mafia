-- Run once in the Supabase SQL editor.
-- Row level security is on with NO policies, so the public (anon) key can read and write nothing.
-- Only the server, with the service role key, touches these tables.
create table if not exists public.games (
  code text primary key,
  version integer not null,
  state jsonb not null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  creator text
);
create index if not exists games_creator on public.games (creator, created_at);
create table if not exists public.presence (
  code text not null references public.games (code) on delete cascade,
  player_id text not null,
  seen_at timestamptz not null,
  primary key (code, player_id)
);
alter table public.games enable row level security;
alter table public.presence enable row level security;
revoke all on public.games, public.presence from anon, authenticated;
grant all on public.games, public.presence to service_role;
