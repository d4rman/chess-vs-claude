// Экраны «Профиль», «Друзья» и чужой профиль. Данные: локальная история (свой профиль) или Supabase.
import * as cloud from './cloud.js';
import * as R from './review.js';
import * as S from './stats.js';
import { divisionOf } from './ranked.js';

const rankText = (r) => (r == null ? 'нет' : `${r} · ${divisionOf(r).label}`);
import { ACHIEVEMENTS, unlocked, mainOpening } from './achievements.js';
import * as Aw from './awards.js';
import { counted } from './void.js';

const $ = (id) => document.getElementById(id);
// Всё, что пришло с сервера или из PGN, экранируем: чужие строки не должны стать HTML
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const RES = { win: 'Победа', loss: 'Поражение', draw: 'Ничья' };

let D; // {achievements(), history(), pz(), openReview(h, meName), showTab(t)}
let back = 'friends';

export function initSocial(deps) {
  D = deps;
  let t;
  $('fr-search').oninput = () => { clearTimeout(t); t = setTimeout(searchPeople, 300); };
}

function profileHtml({ name, sub, rows, puzzleRating, puzzlesSolved, ranked, streak = 0 }) {
  const s = S.summarize(rows);
  const b = s.bots;
  const pct = (x) => (b.total ? (x / b.total) * 100 : 0);
  const groups = s.groups.map((g) => `<tr><td>${esc(g.label)}</td><td class="n res-win">${g.win}</td><td class="n res-loss">${g.loss}</td><td class="n">${g.draw}</td></tr>`).join('');
  return `<div class="prof-head"><div class="ava big me">${esc(name[0]?.toUpperCase() || '?')}</div>
      <div><h1>${esc(name)}</h1><div class="muted small-text">${esc(sub)}</div></div></div>
    <div class="section-title">Партии против ботов</div>
    <div class="tiles">
      <div class="tile"><b>${b.total}</b><span>сыграно</span></div>
      <div class="tile win"><b>${b.win}</b><span>побед</span></div>
      <div class="tile loss"><b>${b.loss}</b><span>поражений</span></div>
      <div class="tile"><b>${b.draw}</b><span>ничьих</span></div>
    </div>
    <div class="wl"><i style="width:${pct(b.win)}%;background:var(--accent)"></i><i style="width:${pct(b.draw)}%;background:#8b8987"></i><i style="width:${pct(b.loss)}%;background:#e5604f"></i></div>
    <div class="tiles" style="grid-template-columns:1fr 1fr">
      <div class="tile"><b>${ranked == null ? '—' : esc(rankText(ranked))}</b><span>рейтинг против ботов</span></div>
      <div class="tile"><b>${streak}</b><span>дней подряд</span></div>
      <div class="tile"><b>${puzzleRating ?? 1500}</b><span>рейтинг в задачах</span></div>
      <div class="tile"><b>${puzzlesSolved ?? 0}</b><span>задач решено</span></div>
    </div>
    ${groups ? `<div class="card"><table><tr><th>Соперник</th><th class="n">В</th><th class="n">П</th><th class="n">Н</th></tr>${groups}</table>
      ${s.imported ? `<p class="muted small-text">Партии с chess.com (${s.imported}) в счёт против ботов не входят.</p>` : ''}</div>` : ''}`;
}

function gamesList(el, games, meName) {
  if (!games.length) { el.innerHTML = '<p class="muted">Партий пока нет.</p>'; return; }
  el.innerHTML = '';
  for (const h of games) {
    const b = document.createElement('button');
    b.className = 'person';
    b.innerHTML = `<div class="grow"><div><b class="res-${esc(h.outcome)}">${RES[h.outcome] || ''}</b> · ${esc(h.opponent)}</div>
      <div class="tag">${h.void ? 'не засчитано · ' : ''}${new Date(h.date).toLocaleDateString('ru-RU')} · ${esc(h.reason)}${R.playedLine(h) ? ' · ' + R.playedLine(h) : h.analysis ? ' · есть разбор' : ''}</div></div><span class="muted">›</span>`;
    b.onclick = () => D.openReview(h, meName);
    el.appendChild(b);
  }
}

// ---------- блестящие ходы ----------
// list: [{id, d, o, p, s}] (p: полуход с 1); open(x) открывает партию на этом ходе
function brillList(el, list, open) {
  if (!list.length) { el.innerHTML = '<p class="muted small-text">Пока нет. Блестящий ход: жертва фигуры, которая работает.</p>'; return; }
  el.innerHTML = '';
  for (const x of list) {
    const b = document.createElement('button');
    b.className = 'person';
    b.innerHTML = `<div class="grow"><div><b class="brill">!!</b> ${Math.ceil(x.p / 2)}${x.p % 2 ? '.' : '...'} ${esc(x.s)}</div>
      <div class="tag">${esc(x.o)} · ${new Date(x.d).toLocaleDateString('ru-RU')}</div></div><span class="muted">›</span>`;
    b.onclick = () => open(x);
    el.appendChild(b);
  }
}

// Свой профиль: список и разбор всех партий. Во время разбора обновляется только строка прогресса.
let brillDone = -1;
function renderBrill() {
  const box = $('brill-box');
  if (!box) return;
  const bulk = D.bulk();
  if (bulk && bulk.done === brillDone && $('brill-prog')) {
    $('brill-prog').textContent = progText(bulk);
    return;
  }
  brillDone = bulk ? bulk.done : -1;
  const all = D.brilliants();
  const todo = D.history().filter((h) => !h.analysis && h.moves?.length && h.player);
  const mins = Math.max(1, Math.round(todo.reduce((s, h) => s + h.moves.length + 1, 0) * 0.45 / 60));
  box.innerHTML = `<div class="section-title">Блестящие ходы: ${all.length}</div><div class="card">`
    + (bulk ? `<p id="brill-prog" class="small-text">${progText(bulk)}</p><button id="brill-run" class="small" style="width:100%">Остановить</button>`
      : todo.length ? `<p class="muted small-text">Без разбора ${todo.length} партий, это примерно ${mins} мин. Можно остановить и продолжить позже.</p>
        <button id="brill-run" class="small primary" style="width:100%">Разобрать все партии</button>`
      : '<p class="muted small-text">Все партии разобраны.</p>')
    + '<div id="brill-list"></div></div>';
  const run = $('brill-run');
  if (run) run.onclick = () => { D.analyzeAll(renderBrill); renderBrill(); };
  brillList($('brill-list'), all.slice(0, 20).map(({ h, ply, san }) => ({ h, d: h.date, o: h.opponent, p: ply, s: san })), (x) => D.openReview(x.h, null, x.p));
}
const progText = (b) => `Разбираю партии: ${b.done} из ${b.total}${b.n ? `, ход ${b.ply} из ${b.n}` : ''}`;

// Награды за рейтинг и серии; got: Set id
function awardsHtml(got) {
  let html = `<div class="section-title">Награды: ${got.size} из ${Aw.AWARDS.length}</div>`;
  for (const g of [...new Set(Aw.AWARDS.map((a) => a.group))]) {
    html += `<div class="ach-group">${g}</div><div class="ach-grid">`;
    for (const a of Aw.AWARDS.filter((x) => x.group === g)) {
      const on = got.has(a.id);
      html += `<div class="ach${on ? ' on' : ''}"><b>${on ? '✓ ' : ''}${esc(a.name)}</b><span>${esc(a.hint)}</span></div>`;
    }
    html += '</div>';
  }
  return html;
}

// Чем игрок играет чаще всего и с каким результатом, отдельно белыми и чёрными
function weekHtml(hist) {
  const w = S.weekStats(hist, Date.now(), (h) => (h.analysis?.evals && h.player ? R.gameAccuracy(h.analysis.evals)[h.player] : null), mainOpening);
  if (!w.n) return '<div class="section-title">Эта неделя</div><div class="card muted small-text">За 7 дней партий не было.</div>';
  const name = (id) => ACHIEVEMENTS.find((a) => a.id === id)?.name || id;
  return `<div class="section-title">Эта неделя</div><div class="card week">
    <div class="tiles"><div class="tile"><b>${w.n}</b><span>партий</span></div><div class="tile win"><b>${w.win}</b><span>побед</span></div>
    <div class="tile"><b>${w.acc ?? '–'}</b><span>точность</span></div><div class="tile loss"><b>${w.blunders ?? '–'}</b><span>ошибок за партию</span></div></div>
    ${w.best ? `<p class="small-text">Лучший дебют: <b>${esc(name(w.best.id))}</b> · ${w.best.pts} из ${w.best.n}</p>` : ''}
    ${w.acc == null ? '<p class="muted small-text">Разбери партии, чтобы видеть точность и ошибки.</p>' : ''}</div>`;
}

function openingStatsHtml(hist) {
  const by = { w: new Map(), b: new Map() };
  for (const h of hist) {
    if (!h.moves?.length || !h.player || h.mode === 'local' || !h.outcome) continue;
    const id = mainOpening(h.moves);
    if (!id) continue;
    const s = by[h.player].get(id) || { n: 0, win: 0, draw: 0, loss: 0 };
    s.n++;
    s[h.outcome]++;
    by[h.player].set(id, s);
  }
  if (!by.w.size && !by.b.size) return '';
  const name = (id) => ACHIEVEMENTS.find((a) => a.id === id)?.name || id;
  let html = '<div class="section-title">Мои дебюты</div>';
  for (const side of ['w', 'b']) {
    const rows = [...by[side]].sort((a, b) => b[1].n - a[1].n).slice(0, 8);
    if (!rows.length) continue;
    html += `<div class="card"><table><tr><th>${side === 'w' ? 'Белыми' : 'Чёрными'}</th><th class="n">Игр</th><th class="n">В/Н/П</th><th class="n">Очки</th></tr>`
      + rows.map(([id, s]) => `<tr><td>${esc(name(id))}</td><td class="n">${s.n}</td><td class="n"><span class="res-win">${s.win}</span>/${s.draw}/<span class="res-loss">${s.loss}</span></td><td class="n">${Math.round(((s.win + s.draw / 2) / s.n) * 100)}%</td></tr>`).join('')
      + '</table></div>';
  }
  return html + '<p class="muted small-text">По партиям против ботов и импортированным с chess.com.</p>';
}

// ids: Set открытых дебютов; counts: Map id -> {count}
function achHtml(ids, counts, note = '') {
  const total = ACHIEVEMENTS.length;
  const groups = { w: 'Выбор белых', b: 'Выбор чёрных', any: 'Любой стороной' };
  let html = `<div class="section-title">Дебюты: ${ids.size} из ${total}</div>
    <div class="wl"><i style="width:${(ids.size / total) * 100}%;background:var(--accent)"></i></div>
    <p class="muted small-text">Засчитывается дебют, сыгранный твоей стороной в партии против Claude или Stockfish. ${note}</p>`;
  for (const side of ['w', 'b', 'any']) {
    html += `<div class="ach-group">${groups[side]}</div><div class="ach-grid">`;
    for (const a of ACHIEVEMENTS.filter((x) => x.side === side).sort((x, y) => ids.has(y.id) - ids.has(x.id))) { // открытые первыми
      const on = ids.has(a.id);
      const n = counts.get(a.id)?.count || 0;
      const line = a.lines[0].split(' ').map((m, i) => (i % 2 ? m : `${i / 2 + 1}.${m}`)).join(' ');
      html += `<div class="ach${on ? ' on' : ''}"><b>${on ? '✓ ' : ''}${esc(a.name)}</b><span>${on ? (n > 1 ? `сыграно ${n} раз` : 'открыто') : esc(line)}</span></div>`;
    }
    html += '</div>';
  }
  return html;
}

// ---------- свой профиль ----------
export function renderProfile() {
  const el = $('scr-profile');
  const pz = D.pz();
  const hist = D.history();
  el.innerHTML = profileHtml({
    name: cloud.me?.username || 'Вы',
    sub: cloud.me ? 'Профиль виден другим игрокам' : 'Без аккаунта: статистика только на этом устройстве',
    rows: S.rowsFromHistory(counted(hist)), puzzleRating: pz.rating, puzzlesSolved: pz.solved, ranked: D.rankedRating(), streak: D.streak(),
  }) + weekHtml(counted(hist)) + '<div id="brill-box"></div>' + D.rankedCard() + accountHtml() + awardsHtml(D.awards()) + openingStatsHtml(counted(hist)) + achHtml(D.achievements().ids, D.achievements().counts)
    + '<div class="section-title">Последние партии</div><div id="my-games"></div>';
  gamesList($('my-games'), hist.filter((h) => h.moves?.length).slice(0, 30), null);
  brillDone = -1;
  renderBrill();
  wireAccount();
}

function accountHtml() {
  if (!cloud.enabled) return '<div class="card muted small-text">Аккаунты и друзья заработают, когда подключим сервер.</div>';
  if (cloud.me) return '<div class="card row" style="align-items:center;margin-top:12px"><span class="muted small-text">Партии сохраняются в аккаунт и видны друзьям.</span><button id="au-out" class="small" style="flex:none">Выйти</button></div>'
    + '<div class="card"><button id="au-restore" class="small" style="width:100%">Загрузить партии из аккаунта</button><p id="au-restore-msg" class="muted small-text" hidden></p></div>';
  return `<div class="card auth"><b>Аккаунт для друзей</b><p class="muted small-text">Войди, чтобы друзья видели твои партии и статистику.</p>
    <input id="au-email" type="email" placeholder="Почта" autocomplete="email" autocapitalize="off">
    <input id="au-pass" type="password" placeholder="Пароль, от 6 символов" autocomplete="current-password">
    <input id="au-name" type="text" placeholder="Ник (нужен только при регистрации)" autocomplete="username" autocapitalize="off" spellcheck="false">
    <p id="au-msg" class="small-text warn"></p>
    <div class="row"><button id="au-up">Регистрация</button><button id="au-in" class="primary">Войти</button></div></div>`;
}

function wireAccount() {
  const out = $('au-out');
  if (out) out.onclick = async () => { try { await cloud.signOut(); } catch (e) { alert(e.message); } };
  const rb = $('au-restore');
  if (rb) rb.onclick = async () => {
    const msg = $('au-restore-msg');
    rb.disabled = true;
    msg.hidden = false;
    msg.textContent = 'Загружаю…';
    try {
      const before = D.history().length;
      const r = await D.restoreGames();
      const added = D.history().length - before;
      if (added) return renderProfile();
      msg.textContent = r.total ? `В аккаунте ${r.total} партий, все уже есть на телефоне.` : 'В аккаунте нет сохранённых партий.';
    } catch (e) {
      msg.textContent = 'Не получилось: ' + e.message;
    }
    rb.disabled = false;
  };
  if (!$('au-in')) return;
  const run = async (fn) => {
    const msg = $('au-msg');
    msg.textContent = '';
    const email = $('au-email').value.trim();
    const pass = $('au-pass').value;
    if (!email || !pass) { msg.textContent = 'Введи почту и пароль.'; return; }
    for (const b of [$('au-in'), $('au-up')]) b.disabled = true;
    try {
      await fn(email, pass);
    } catch (e) {
      msg.textContent = e.message;
    }
    for (const b of [$('au-in'), $('au-up')]) if (b) b.disabled = false;
  };
  $('au-in').onclick = () => run((e, p) => cloud.signIn(e, p));
  $('au-up').onclick = () => run(async (e, p) => {
    const r = await cloud.signUp(e, p, $('au-name').value.trim());
    if (r.needConfirm) $('au-msg').textContent = 'Готово. Открой письмо на почте, подтверди адрес и потом нажми «Войти».';
  });
}

// ---------- друзья ----------
const personRow = (p, actions = '') => `<div class="ava">${esc(p.username[0].toUpperCase())}</div>
  <div class="grow"><b>${esc(p.username)}</b><div class="tag">Рейтинг: ${esc(rankText(p.ranked_rating))} · задачи ${p.puzzle_rating ?? 1500}</div></div>${actions}`;

export async function renderFriends() {
  const need = $('friends-need');
  const box = $('friends-box');
  const ready = cloud.enabled && cloud.me;
  need.hidden = !!ready;
  box.hidden = !ready;
  if (!ready) {
    need.textContent = cloud.enabled
      ? 'Войди во вкладке «Профиль», чтобы искать игроков и добавлять друзей.'
      : 'Друзья заработают, когда подключим сервер.';
    return;
  }
  const list = $('fr-list');
  list.innerHTML = '<p class="muted">Загрузка…</p>';
  let all;
  try { all = await cloud.friends(); } catch (e) { list.textContent = e.message; return; }
  list.innerHTML = '';
  const section = (title, people, actions) => {
    if (!people.length) return;
    list.insertAdjacentHTML('beforeend', `<div class="section-title">${title}</div>`);
    for (const p of people) {
      const b = document.createElement('div');
      b.className = 'person';
      b.innerHTML = personRow(p, actions(p));
      b.onclick = (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act) friendAction(act, p.id).then(renderFriends);
        else openPerson(p);
      };
      list.appendChild(b);
    }
  };
  section('Заявки в друзья', all.filter((p) => p.status === 'incoming'),
    () => '<button class="small primary" data-act="accept">Принять</button><button class="small" data-act="remove">✕</button>');
  section('Друзья', all.filter((p) => p.status === 'friend'), () => '<span class="muted">›</span>');
  section('Отправленные заявки', all.filter((p) => p.status === 'outgoing'), () => '<button class="small" data-act="remove">Отменить</button>');
  if (!all.length) list.innerHTML = '<p class="muted">Друзей пока нет. Найди игрока по нику выше.</p>';
}

async function friendAction(act, id) {
  try {
    if (act === 'add') await cloud.addFriend(id);
    else if (act === 'accept') await cloud.acceptFriend(id);
    else if (act === 'remove') {
      if (!confirm('Удалить из друзей или отменить заявку?')) return;
      await cloud.removeFriend(id);
    }
  } catch (e) {
    alert(e.message);
  }
}

async function searchPeople() {
  const out = $('fr-results');
  const q = $('fr-search').value;
  if (!q.trim()) { out.innerHTML = ''; return; }
  try {
    const people = (await cloud.search(q)).filter((p) => p.id !== cloud.me?.id);
    if ($('fr-search').value !== q) return;
    out.innerHTML = people.length ? '' : '<p class="muted">Никого не нашли.</p>';
    for (const p of people) {
      const b = document.createElement('button');
      b.className = 'person';
      b.innerHTML = personRow(p, '<span class="muted">›</span>');
      b.onclick = () => openPerson(p);
      out.appendChild(b);
    }
  } catch (e) {
    out.textContent = e.message;
  }
}

// ---------- чужой профиль ----------
export async function openPerson(p) {
  back = 'friends';
  D.showTab('person');
  const el = $('scr-person');
  el.innerHTML = '<button class="link" id="pp-back">‹ Назад</button><p class="muted">Загрузка…</p>';
  $('pp-back').onclick = () => D.showTab(back);
  let rows, status, games;
  try {
    [rows, status, games] = await Promise.all([
      cloud.statsOf(p.id),
      cloud.friends().then((f) => f.find((x) => x.id === p.id)?.status || null),
      cloud.gamesOf(p.id),
    ]);
  } catch (e) {
    el.insertAdjacentHTML('beforeend', `<p class="warn">${esc(e.message)}</p>`);
    return;
  }
  const btn = {
    null: '<button class="primary" data-act="add">Добавить в друзья</button>',
    outgoing: '<button data-act="remove">Заявка отправлена · отменить</button>',
    incoming: '<button class="primary" data-act="accept">Принять заявку</button>',
    friend: '<button data-act="remove">Удалить из друзей</button>',
  }[status];
  el.innerHTML = '<button class="link" id="pp-back">‹ Назад</button>'
    + profileHtml({ name: p.username, sub: status === 'friend' ? 'Ваш друг' : 'Игрок', rows, puzzleRating: p.puzzle_rating, puzzlesSolved: p.puzzles_solved, ranked: p.ranked_rating, streak: Aw.liveStreak(p.app_data?.streak || {}) })
    + `<div class="section-title">Блестящие ходы: ${(p.app_data?.brill || []).length}</div><div class="card" id="pp-brill"></div>`
    + `<div class="row" id="pp-act">${btn}</div><div class="section-title">Партии</div><div id="pp-games"></div>`;
  brillList($('pp-brill'), Array.isArray(p.app_data?.brill) ? p.app_data.brill : [], async (x) => {
    try {
      const g = games.find((h) => h.id === String(x.id)) || await cloud.gameOf(p.id, x.id);
      if (g) D.openReview(g, p.username, x.p);
      else alert('Партия видна только друзьям.');
    } catch (e) { alert(e.message); }
  });
  $('pp-back').onclick = () => D.showTab(back);
  $('pp-act').onclick = async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    await friendAction(act, p.id);
    openPerson(p);
  };
  if (status === 'friend') {
    gamesList($('pp-games'), games, p.username);
    const u = unlocked(games);
    el.insertAdjacentHTML('beforeend', awardsHtml(Aw.earned(Aw.awardStats(counted(games), p.app_data?.ranked?.peak, p.app_data?.streak))) + openingStatsHtml(counted(games)));
    el.insertAdjacentHTML('beforeend', achHtml(new Set(u.keys()), u, 'Считаются последние 50 партий.'));
  }
  else $('pp-games').innerHTML = '<p class="muted">Партии видны только друзьям.</p>';
}
