create or replace function public.player_page_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  if new.player_status is distinct from old.player_status then
    new.updated_at = now();
  end if;
  return new;
end;
$$;

drop trigger if exists player_page_touch_updated_at on public.player_page;

create trigger player_page_touch_updated_at
before update of player_status on public.player_page
for each row
execute function public.player_page_touch_updated_at();
