create table if not exists public.alex_facebook_posts (
  canonical_key text primary key,
  page_id text not null,
  status text not null default 'pending'
    check (status in ('pending', 'published', 'failed', 'needs_review')),
  message text not null,
  message_hash text not null,
  facebook_post_id text,
  error_message text,
  attempt_count integer not null default 1 check (attempt_count > 0),
  token_fingerprint text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);

create index if not exists alex_facebook_posts_status_updated_idx
  on public.alex_facebook_posts (status, updated_at desc);

alter table public.alex_facebook_posts enable row level security;
revoke all on public.alex_facebook_posts from anon, authenticated;
grant all on public.alex_facebook_posts to service_role;

create table if not exists public.alex_facebook_publisher_config (
  player_key text primary key check (player_key = 'alex'),
  baseline_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.alex_facebook_publisher_config enable row level security;
revoke all on public.alex_facebook_publisher_config from anon, authenticated;
grant all on public.alex_facebook_publisher_config to service_role;

alter table public.alex_facebook_publisher_config
  add column if not exists baseline_keys text[] not null default '{}'::text[];
