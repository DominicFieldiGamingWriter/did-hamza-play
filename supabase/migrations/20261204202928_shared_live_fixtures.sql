create table if not exists public.shared_live_fixtures (
  fixture_id bigint not null check (fixture_id > 0),
  kickoff_at timestamptz not null,
  lifecycle_state text not null default 'requested'
    check (lifecycle_state in ('requested', 'live', 'awaiting_final', 'finished', 'cancelled')),
  provider_status text,
  requested_by text[] not null default '{}'::text[]
    check (requested_by <@ array['ben', 'hamza']::text[]),
  snapshot jsonb not null default '{}'::jsonb,
  checked_at timestamptz,
  updated_at timestamptz not null default now(),
  last_error text,
  primary key (fixture_id, kickoff_at)
);
create index if not exists shared_live_fixtures_state_kickoff_idx
  on public.shared_live_fixtures (lifecycle_state, kickoff_at);
create index if not exists shared_live_fixtures_updated_at_idx
  on public.shared_live_fixtures (updated_at desc);
alter table public.shared_live_fixtures enable row level security;
revoke all on table public.shared_live_fixtures from anon, authenticated;
grant select, insert, update, delete on table public.shared_live_fixtures to service_role;
insert into public.shared_live_fixtures (
  fixture_id, kickoff_at, lifecycle_state, provider_status, requested_by, snapshot, checked_at, updated_at
)
select
  (live_fixture->>'id')::bigint,
  coalesce(live_fixture->>'date', live_fixture->>'event_date', live_fixture->>'kickoff_at')::timestamptz,
  case when lower(coalesce(live_fixture->>'status', live_fixture->'time'->>'status', '')) in
    ('finished','complete','completed','fulltime','ft','afterextratime','aet','afterpenalties','ap')
    then 'awaiting_final' else 'live' end,
  coalesce(live_fixture->>'status', live_fixture->'time'->>'status'),
  array['ben','hamza']::text[],
  (live_fixture - 'player_status') || jsonb_build_object('raw_incidents', coalesce(live_fixture->'incidents', '[]'::jsonb)),
  coalesce((live_fixture->>'targeted_checked_at')::timestamptz, now()),
  now()
from public.player_page
where id = 1 and live_fixture is not null
  and jsonb_typeof(live_fixture) = 'object'
  and coalesce(live_fixture->>'id', live_fixture->>'event_id') ~ '^[0-9]+$'
  and coalesce(live_fixture->>'date', live_fixture->>'event_date', live_fixture->>'kickoff_at') is not null
  and coalesce(live_fixture->>'status', live_fixture->'time'->>'status', '') ~* '^(live|inprogress|inplay|1st_half|halftime|2nd_half|extratime|penaltyshootout|overtime)$'
on conflict (fixture_id, kickoff_at) do nothing;
