-- Модовый режим с друзьями по сети. Выполнить один раз в Supabase SQL Editor.
create table if not exists public.mod_games (
  id uuid primary key default gen_random_uuid(),
  white uuid not null references public.profiles on delete cascade,
  black uuid not null references public.profiles on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles on delete cascade,
  status text not null default 'invite' check (status in ('invite', 'active', 'done', 'declined')),
  state jsonb not null,
  version int not null default 0,
  updated_at timestamptz not null default now(),
  check (white <> black)
);
create index if not exists mod_games_white on public.mod_games (white);
create index if not exists mod_games_black on public.mod_games (black);
alter table public.mod_games enable row level security;

drop policy if exists "мод: свои партии" on public.mod_games;
create policy "мод: свои партии" on public.mod_games for select to authenticated
  using ((select auth.uid()) in (white, black));
drop policy if exists "мод: вызов другу" on public.mod_games;
create policy "мод: вызов другу" on public.mod_games for insert to authenticated
  with check (
    created_by = (select auth.uid()) and (select auth.uid()) in (white, black)
    and exists (select 1 from public.friendships f where f.status = 'accepted'
      and ((f.requester = white and f.addressee = black) or (f.requester = black and f.addressee = white)))
  );
drop policy if exists "мод: ход" on public.mod_games;
create policy "мод: ход" on public.mod_games for update to authenticated
  using ((select auth.uid()) in (white, black)) with check ((select auth.uid()) in (white, black));

grant select, insert on public.mod_games to authenticated;
grant update (state, status, version, updated_at) on public.mod_games to authenticated;
