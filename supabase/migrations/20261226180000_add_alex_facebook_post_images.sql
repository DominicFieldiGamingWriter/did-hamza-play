alter table public.alex_facebook_posts
  add column if not exists facebook_photo_id text,
  add column if not exists image_url text;

comment on column public.alex_facebook_posts.facebook_photo_id is
  'Meta photo ID currently attached to the Page post.';

comment on column public.alex_facebook_posts.image_url is
  'Public Did Alex Win image URL corresponding to the result outcome.';
