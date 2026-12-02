-- Схема для профилей, друзей и партий. Выполнить один раз в Supabase: SQL Editor -> New query -> вставить -> Run.
-- Повторный запуск безопасен только на пустом проекте.

-- ---------- профили ----------
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  puzzle_rating int not null default 1500,
  puzzles_solved int not null default 0,
  ranked_rating int check (ranked_rating >= 100),
  app_data jsonb,
  created_at timestamptz not null default now()
);
create unique index profiles_username_lower on public.profiles (lower(username));

-- Профиль создаётся при регистрации из ника в metadata; занятый ник отменяет регистрацию
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username) values (new.id, new.raw_user_meta_data ->> 'username');
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- друзья ----------
create table public.friendships (
  requester uuid not null default auth.uid() references public.profiles on delete cascade,
  addressee uuid not null references public.profiles on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);

create function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a))
  );
$$;

-- ---------- партии ----------
create table public.games (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  id text not null,
  played_at timestamptz not null,
  mode text not null check (mode in ('claude', 'stockfish', 'import')),
  opponent text not null,
  grp text not null,
  outcome text not null check (outcome in ('win', 'loss', 'draw')),
  reason text,
  player text not null check (player in ('w', 'b')),
  moves jsonb not null,
  analysis jsonb,
  opening text,
  primary key (user_id, id)
);
create index games_user_played on public.games (user_id, played_at desc);

-- Счётчики видны всем (для профиля), сами партии только владельцу и друзьям
create function public.profile_stats(uid uuid) returns table (mode text, grp text, outcome text, n bigint)
language sql stable security definer set search_path = '' as $$
  select g.mode, g.grp, g.outcome, count(*) from public.games g where g.user_id = uid group by 1, 2, 3;
$$;

-- ---------- права ----------
alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.games enable row level security;

revoke all on public.profiles, public.friendships, public.games from anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant update (username, puzzle_rating, puzzles_solved, ranked_rating, app_data) on public.profiles to authenticated;
grant select, insert, delete on public.friendships to authenticated;
grant update (status) on public.friendships to authenticated;
grant select, insert, update, delete on public.games to authenticated;

revoke execute on function public.are_friends(uuid, uuid) from public, anon;
grant execute on function public.are_friends(uuid, uuid) to authenticated;
revoke execute on function public.profile_stats(uuid) from public, anon;
grant execute on function public.profile_stats(uuid) to authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create policy "профили видны всем" on public.profiles for select to anon, authenticated using (true);
create policy "свой профиль" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "свои дружбы" on public.friendships for select to authenticated
  using ((select auth.uid()) in (requester, addressee));
create policy "заявка от себя" on public.friendships for insert to authenticated
  with check (requester = (select auth.uid()) and status = 'pending');
create policy "принять входящую" on public.friendships for update to authenticated
  using (addressee = (select auth.uid())) with check (addressee = (select auth.uid()) and status = 'accepted');
create policy "удалить свою" on public.friendships for delete to authenticated
  using ((select auth.uid()) in (requester, addressee));

create policy "свои и друзей" on public.games for select to authenticated
  using (user_id = (select auth.uid()) or public.are_friends(user_id, (select auth.uid())));
create policy "писать свои" on public.games for insert to authenticated with check (user_id = (select auth.uid()));
create policy "менять свои" on public.games for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "удалять свои" on public.games for delete to authenticated using (user_id = (select auth.uid()));
