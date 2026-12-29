create table if not exists public.player_match_archive (
  fixture_id bigint not null,
  kickoff_at timestamptz not null,
  slug text not null,
  record jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (fixture_id, kickoff_at)
);

create unique index if not exists player_match_archive_slug_idx
  on public.player_match_archive (slug);

create index if not exists player_match_archive_kickoff_idx
  on public.player_match_archive (kickoff_at desc);

alter table public.player_match_archive enable row level security;

-- Match pages are rendered on the server with the service-role key.
revoke all on table public.player_match_archive from public, anon, authenticated;
grant select, insert, update on table public.player_match_archive to service_role;

comment on table public.player_match_archive is
  'Cached completed Hamza Choudhury matches used for indexable /matches pages.';
