-- Партии «не засчитано (технический сбой)». Выполнить один раз в Supabase SQL Editor.
-- Пометка хранится в games.voided; статистика профиля такие партии не считает.
alter table public.games add column if not exists voided boolean not null default false;

create or replace function public.profile_stats(uid uuid) returns table (mode text, grp text, outcome text, n bigint)
language sql stable security definer set search_path = '' as $$
  select g.mode, g.grp, g.outcome, count(*) from public.games g where g.user_id = uid and not g.voided group by 1, 2, 3;
$$;
revoke execute on function public.profile_stats(uuid) from public, anon;
grant execute on function public.profile_stats(uuid) to authenticated;
