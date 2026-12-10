// Edge Function «notify»: шлёт push второму участнику сетевой партии (мод или вдвоём против бота).
// Секрет VAPID_PRIVATE_KEY (JWK) задаётся в Supabase → Edge Functions → Secrets, в репозитории его нет.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildPushHTTPRequest } from 'npm:@pushforge/builder@2.0.4';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const reply = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// новый секретный ключ (SUPABASE_SECRET_KEYS), если нет, старый service_role
const secret = (() => { try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default; } catch { return null; } })()
  || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(Deno.env.get('SUPABASE_URL')!, secret, { auth: { persistSession: false } });
const privateJWK = JSON.parse(Deno.env.get('VAPID_PRIVATE_KEY') || 'null');
const APP = 'https://d4rman.github.io/chess-vs-claude/';

// Текст уведомления по состоянию партии; null, если второму игроку делать нечего
function message(row: any, caller: string, other: string, name: string, reason: string) {
  const st = row.state;
  if (row.status === 'invite') return row.created_by === caller ? `${name} зовёт тебя играть` : null;
  if (row.status !== 'active' && !st.result) return null;
  if (st.result) return `Партия с ${name} окончена`;
  if (st.kind === 'coop') {
    if (reason === 'chat') return `${name}: ${String(st.chat.at(-1)?.t || '').slice(0, 100)}`;
    const teamTurn = st.moves.length % 2 === (st.side === 'w' ? 0 : 1);
    if (!teamTurn || st.props[other]) return null;
    return st.props[caller] ? `${name} предложил ход. Твой вариант?` : 'Бот сходил. Предложи ход';
  }
  const otherColor = row.white === other ? 'w' : 'b';
  return st.fen?.split(' ')[1] === otherColor ? `${name} сходил. Твой ход` : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!privateJWK) return reply(500, { error: 'VAPID_PRIVATE_KEY не задан' });
  const jwt = req.headers.get('Authorization')?.replace(/^Bearer /, '');
  const { data: { user } } = await admin.auth.getUser(jwt);
  if (!user) return reply(401, { error: 'нужен вход' });
  const { game_id, reason } = await req.json().catch(() => ({}));
  const { data: row } = await admin.from('mod_games').select('*').eq('id', game_id).maybeSingle();
  if (!row || ![row.white, row.black].includes(user.id)) return reply(403, { error: 'не твоя партия' });
  const other = row.white === user.id ? row.black : row.white;
  const { data: prof } = await admin.from('profiles').select('username').eq('id', user.id).maybeSingle();
  const body = message(row, user.id, other, prof?.username || 'Друг', reason);
  if (!body) return reply(200, { sent: 0 });

  const title = row.state.kind === 'coop' ? 'Вдвоём против бота' : 'Мод со скиллами';
  const { data: subs } = await admin.from('push_subs').select('endpoint, sub').eq('user_id', other);
  let sent = 0;
  for (const s of subs || []) {
    try {
      const r = await buildPushHTTPRequest({
        privateJWK, subscription: s.sub,
        message: { payload: { title, body, tag: 'game-' + row.id, url: APP }, adminContact: APP, options: { ttl: 3600, urgency: 'high' } },
      });
      const res = await fetch(r.endpoint, { method: 'POST', headers: r.headers, body: r.body });
      if (res.status === 404 || res.status === 410) await admin.from('push_subs').delete().eq('endpoint', s.endpoint); // подписка умерла
      else if (res.ok) sent++;
    } catch { /* одна подписка не мешает остальным */ }
  }
  return reply(200, { sent });
});
