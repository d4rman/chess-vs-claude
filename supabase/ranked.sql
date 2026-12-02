-- Рейтинг соревновательного режима в профиле. Выполнить один раз: Supabase -> SQL Editor -> New query -> вставить -> Run.
alter table public.profiles add column if not exists ranked_rating int check (ranked_rating >= 100);
create index if not exists profiles_ranked_rating on public.profiles (ranked_rating desc);
grant update (ranked_rating) on public.profiles to authenticated;
