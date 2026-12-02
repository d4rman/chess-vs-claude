-- Прогресс в аккаунте: рейтинговые партии, дебюты, достижения, серия дней. Выполнить один раз в Supabase SQL Editor.
alter table public.profiles add column if not exists app_data jsonb;
grant update (app_data) on public.profiles to authenticated;
