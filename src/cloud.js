// Аккаунты, профили, друзья и партии в Supabase. Ключ в config.js публичный (publishable):
// доступ к данным режут правила RLS из supabase/schema.sql, а не секретность ключа.
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const enabled = !!(SUPABASE_URL && SUPABASE_KEY);
const sb = enabled ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

export let me = null; // {id, username, puzzle_rating, puzzles_solved}

const RU = [
  [/invalid login credentials/i, 'Неверная почта или пароль.'],
  [/email not confirmed/i, 'Почта не подтверждена. Открой письмо от Supabase и нажми ссылку.'],
  [/already registered/i, 'Эта почта уже зарегистрирована. Войди.'],
  [/database error saving new user/i, 'Этот ник уже занят или в нём есть недопустимые символы.'],
  [/password should be at least/i, 'Пароль слишком короткий: нужно минимум 6 символов.'],
  [/rate limit|too many/i, 'Слишком много попыток. Подожди минуту.'],
  [/failed to fetch|network/i, 'Нет связи с сервером.'],
  [/duplicate key/i, 'Уже есть.'],
];
function fail(error) {
  const msg = error?.message || String(error);
  throw new Error((RU.find(([re]) => re.test(msg)) || [null, 'Ошибка сервера: ' + msg])[1]);
}
const ok = ({ data, error }) => { if (error) fail(error); return data; };
const need = () => { if (!me) throw new Error('Сначала войди в аккаунт.'); };

async function loadMe(session) {
  me = session?.user
    ? ok(await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle())
    : null;
}

// Свежий профиль с сервера (app_data могли поменять с другого устройства)
export async function refreshMe() {
  if (!me) return;
  me = ok(await sb.from('profiles').select('*').eq('id', me.id).maybeSingle()) || me;
}

// onChange вызывается при входе, выходе и на старте
export function init(onChange) {
  if (!enabled) return;
  sb.auth.onAuthStateChange((_event, session) => {
    // вызовы Supabase внутри колбэка блокируют клиент: откладываем
    setTimeout(async () => {
      try { await loadMe(session); } catch { me = null; }
      onChange();
    }, 0);
  });
}

export const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;

export async function signUp(email, password, username) {
  if (!USERNAME_RE.test(username)) throw new Error('Ник: 3-20 символов, латиница, цифры и _.');
  const taken = ok(await sb.from('profiles').select('id').ilike('username', username.replace(/_/g, '\\_')).maybeSingle());
  if (taken) throw new Error('Этот ник уже занят.');
  const data = ok(await sb.auth.signUp({
    email, password,
    options: { data: { username }, emailRedirectTo: location.origin + location.pathname },
  }));
  return { needConfirm: !data.session };
}
export async function signIn(email, password) { ok(await sb.auth.signInWithPassword({ email, password })); }
export async function signOut() { ok(await sb.auth.signOut()); }

// ---------- партии ----------
const row = (h) => ({
  user_id: me.id, id: String(h.id), played_at: h.date, mode: h.mode, opponent: h.opponent, grp: h.group,
  outcome: h.outcome, reason: h.reason, player: h.player, moves: h.moves, analysis: h.analysis || null, opening: h.opening || null,
  training: h.training || null,
});
// запись сервера -> формат локальной истории
export const fromRow = (r) => ({
  id: r.id, date: r.played_at, mode: r.mode, opponent: r.opponent, group: r.grp, outcome: r.outcome,
  reason: r.reason, player: r.player, moves: r.moves, analysis: r.analysis, opening: r.opening, training: r.training || null, pgn: '',
  void: !!r.voided,
});

// Пометка «не засчитано» отдельным запросом: колонка voided есть только после supabase/v4.sql,
// а общая выгрузка партий не должна ломаться без миграции
export async function saveVoid(id, voided) {
  need();
  ok(await sb.from('games').update({ voided }).eq('user_id', me.id).eq('id', String(id)));
}

// Загружает партии с флагом !synced; возвращает число загруженных
export async function uploadGames(list) {
  need();
  const todo = list.filter((h) => !h.synced && h.moves?.length && h.player); // режим local требует supabase/v2.sql
  for (let i = 0; i < todo.length; i += 50) {
    ok(await sb.from('games').upsert(todo.slice(i, i + 50).map(row), { onConflict: 'user_id,id' }));
  }
  return todo;
}

export async function savePuzzles(rating, solved) {
  if (!me) return;
  ok(await sb.from('profiles').update({ puzzle_rating: rating, puzzles_solved: solved }).eq('id', me.id));
}

// Рейтинг соревновательного режима; колонка из supabase/ranked.sql
export async function saveRanked(rating) {
  if (!me || rating == null) return;
  ok(await sb.from('profiles').update({ ranked_rating: rating }).eq('id', me.id));
}
// Прогресс (рейтинг, дебюты, достижения, серия) одним полем; колонка из supabase/progress.sql
export async function saveAppData(data) {
  if (!me) return;
  ok(await sb.from('profiles').update({ app_data: data }).eq('id', me.id));
  me.app_data = data;
}

// Место в мировом рейтинге: сколько игроков выше + 1
export async function worldPlace(rating) {
  const { count, error } = await sb.from('profiles').select('id', { count: 'exact', head: true }).gt('ranked_rating', rating);
  if (error) fail(error);
  return count + 1;
}

export async function gamesOf(uid, limit = 50) {
  return ok(await sb.from('games').select('*').eq('user_id', uid).order('played_at', { ascending: false }).limit(limit)).map(fromRow);
}
export async function gameOf(uid, id) {
  const r = ok(await sb.from('games').select('*').eq('user_id', uid).eq('id', String(id)).maybeSingle());
  return r && fromRow(r);
}
// Все свои партии с сервера, постранично (Supabase отдаёт не больше 1000 строк за запрос)
export async function myGames() {
  need();
  const out = [];
  for (let i = 0; ; i += 1000) {
    const rows = ok(await sb.from('games').select('*').eq('user_id', me.id).order('played_at', { ascending: false }).range(i, i + 999));
    out.push(...rows.map(fromRow));
    if (rows.length < 1000) return out;
  }
}
export async function statsOf(uid) { return ok(await sb.rpc('profile_stats', { uid })); }

// ---------- push: supabase/v3.sql и функция supabase/functions/notify ----------
export async function savePushSub(sub) {
  need();
  ok(await sb.from('push_subs').upsert({ endpoint: sub.endpoint, user_id: me.id, sub }));
}
// Сказать второму игроку, что в партии что-то произошло; без функции на сервере молча ничего
export function notify(gameId, reason = 'move') {
  if (!me) return;
  sb.functions.invoke('notify', { body: { game_id: gameId, reason } }).catch(() => {});
}

// ---------- задача дня ----------
export async function saveDaily(day, solved, tries, secs) {
  need();
  const { error } = await sb.from('daily_results').insert({ day, solved, tries: Math.min(Math.max(tries, 1), 50), secs: Math.min(Math.max(secs, 0), 86400) });
  if (error && error.code !== '23505') fail(error); // 23505: уже записано сегодня
}
export async function dailyResults(day) {
  need();
  return ok(await sb.from('daily_results').select('*').eq('day', day));
}

// ---------- люди и друзья ----------
export async function search(q) {
  q = q.trim();
  if (!q) return [];
  return ok(await sb.from('profiles').select('*')
    .ilike('username', q.replace(/[%_\\]/g, (c) => '\\' + c) + '%').order('username').limit(20));
}
export async function profileByName(name) {
  return ok(await sb.from('profiles').select('*').ilike('username', name.replace(/[%_\\]/g, (c) => '\\' + c)).maybeSingle());
}

// [{id, username, puzzle_rating, status: 'friend'|'incoming'|'outgoing'}]
export async function friends() {
  need();
  const links = ok(await sb.from('friendships').select('*'));
  if (!links.length) return [];
  const other = (f) => (f.requester === me.id ? f.addressee : f.requester);
  const people = ok(await sb.from('profiles').select('*').in('id', links.map(other)));
  return links.map((f) => ({
    ...people.find((p) => p.id === other(f)),
    status: f.status === 'accepted' ? 'friend' : f.requester === me.id ? 'outgoing' : 'incoming',
  })).filter((p) => p.username);
}

export async function addFriend(uid) {
  need();
  const incoming = ok(await sb.from('friendships').select('*').eq('requester', uid).eq('addressee', me.id).maybeSingle());
  if (incoming) return acceptFriend(uid);
  ok(await sb.from('friendships').insert({ requester: me.id, addressee: uid }));
}
export async function acceptFriend(uid) {
  need();
  ok(await sb.from('friendships').update({ status: 'accepted' }).eq('requester', uid).eq('addressee', me.id));
}
export async function removeFriend(uid) {
  need();
  ok(await sb.from('friendships').delete().or(`and(requester.eq.${me.id},addressee.eq.${uid}),and(requester.eq.${uid},addressee.eq.${me.id})`));
}

// ---------- модовый режим по сети: таблица из supabase/mods.sql ----------
// shortcut: состояние партии считает клиент, сервер проверяет только участников; для игры с друзьями хватает
export async function modInvite(friendId, myColor, state) {
  need();
  const [white, black] = myColor === 'w' ? [me.id, friendId] : [friendId, me.id];
  return ok(await sb.from('mod_games').insert({ white, black, created_by: me.id, state }).select().single());
}
export async function modGames() {
  need();
  return ok(await sb.from('mod_games').select('*').in('status', ['invite', 'active']).order('updated_at', { ascending: false }).limit(20));
}
export async function modGame(id) {
  return ok(await sb.from('mod_games').select('*').eq('id', id).single());
}
export async function modRespond(id, accept) {
  need();
  ok(await sb.from('mod_games').update({ status: accept ? 'active' : 'declined', updated_at: new Date().toISOString() }).eq('id', id).eq('status', 'invite'));
}
// Ход проходит, только если версия не изменилась: иначе соперник успел раньше
export async function modSave(id, version, state) {
  need();
  const rows = ok(await sb.from('mod_games')
    .update({ state, version: version + 1, status: state.result ? 'done' : 'active', updated_at: new Date().toISOString() })
    .eq('id', id).eq('version', version).select());
  if (!rows.length) throw new Error('Позиция изменилась, обновляю.');
  return rows[0];
}
