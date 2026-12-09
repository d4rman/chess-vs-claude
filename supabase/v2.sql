-- v2: партии «Вдвоём» и отметка тренировки в аккаунте, ежедневная задача. Выполнить один раз в Supabase SQL Editor.

-- партии вдвоём на одном телефоне тоже сохраняются
alter table public.games drop constraint if exists games_mode_check;
alter table public.games add constraint games_mode_check check (mode in ('claude', 'stockfish', 'import', 'local'));
-- тренировка дебюта: такие партии не идут в достижения
alter table public.games add column if not exists training text;

-- ---------- ежедневная задача: одна на всех, результаты видят друзья ----------
create table if not exists public.daily_results (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  day date not null,
  solved boolean not null,
  tries int not null check (tries between 1 and 50),
  secs int not null check (secs between 0 and 86400),
  primary key (user_id, day)
);
alter table public.daily_results enable row level security;
revoke all on public.daily_results from anon, authenticated;
grant select, insert on public.daily_results to authenticated;

drop policy if exists "задача дня: свои и друзей" on public.daily_results;
create policy "задача дня: свои и друзей" on public.daily_results for select to authenticated
  using (user_id = (select auth.uid()) or public.are_friends(user_id, (select auth.uid())));
drop policy if exists "задача дня: свой результат" on public.daily_results;
create policy "задача дня: свой результат" on public.daily_results for insert to authenticated
  with check (user_id = (select auth.uid()));
