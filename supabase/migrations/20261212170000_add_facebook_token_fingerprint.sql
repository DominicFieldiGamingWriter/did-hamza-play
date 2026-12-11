alter table public.facebook_page_posts
  add column if not exists token_fingerprint text;

comment on column public.facebook_page_posts.token_fingerprint is
  'SHA-256 fingerprint of the Facebook Page access token used for the attempt; never stores the token itself.';
