// Двое против бота по сети: оба предлагают ход, совпали — ход сделан, разошлись — договариваетесь в чате.
// Партия хранится в mod_games (supabase/mods.sql), state.kind = 'coop'.
import { Chessground } from 'chessground';
import { freshBounds } from './cgbounds.js';
import { Chess } from 'chess.js';
import { BOTS, DEFAULT_BOT } from './config.js';
import * as cloud from './cloud.js';
import * as C from './coop-logic.js';
import { enablePush } from './push.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const colorName = (c) => (c === 'w' ? 'white' : 'black');

let D; // {showTab, engine, sound(), feedback(m), askPromotion(color), played()}
let cg = null;
let cur = null; // {id, version, status, st, friend}
let poll = 0;
let botBusy = false;
let seen = new Map(); // id -> ключ состояния, о котором уже уведомили

export function initCoop(deps) {
  D = deps;
  $('coop-back').onclick = showCoopMenu;
  $('coop-resign').onclick = () => cur && !cur.st.result && confirm('Сдаться вдвоём?') && mutate((s) => C.resign(s));
  $('coop-accept').onclick = () => mutate((s) => C.acceptPartner(s, cloud.me.id));
  $('coop-send').onclick = sendChat;
  $('coop-msg').onkeydown = (e) => { if (e.key === 'Enter') sendChat(); };
  setInterval(checkTurns, 30000); // фон: уведомление, если друг ждёт
}

const coopOnly = (rows) => rows.filter((r) => r.state?.kind === 'coop');

// ---------- меню ----------
export async function showCoopMenu() {
  stopPoll();
  cur = null;
  D.showTab('coopmenu');
  const bots = Object.entries(BOTS).map(([k, b]) => `<option value="${k}"${k === DEFAULT_BOT ? ' selected' : ''}>${esc(b.name)} (${b.elo})</option>`).join('');
  $('scr-coopmenu').innerHTML = `<button class="link" id="coop-menu-back">‹ Главная</button>
    <h1>Вдвоём против бота</h1>
    <p class="muted small-text">Ты и друг играете одной стороной. Каждый предлагает свой ход. Совпали, ход сделан. Разошлись, объясните друг другу в чате и выберите один.</p>
    <div class="card"><label class="field">Бот <select id="coop-bot">${bots}</select></label>
      <div class="seg" id="coop-color"><button data-v="w" class="on">Белыми</button><button data-v="b">Чёрными</button></div></div>
    <div class="card"><div id="coop-net" class="muted small-text">${cloud.me ? 'Загружаю…' : 'Войди в аккаунт во вкладке «Друзья».'}</div></div>`;
  $('coop-menu-back').onclick = () => D.showTab('home');
  $('coop-color').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) for (const x of $('coop-color').children) x.classList.toggle('on', x === b); };
  $('scr-coopmenu').onclick = onMenuClick;
  if (!cloud.me) return;
  enablePush();
  const box = $('coop-net');
  try {
    const [friends, games] = await Promise.all([cloud.friends(), cloud.modGames().then(coopOnly)]);
    const name = (id) => esc(friends.find((f) => f.id === id)?.username || 'друг');
    const rows = games.map((g) => {
      const other = g.white === cloud.me.id ? g.black : g.white;
      const wait = g.status === 'active' && C.needsMe(g.state, cloud.me.id);
      const btn = g.status === 'invite'
        ? (g.created_by === cloud.me.id ? '<span class="muted">ждём ответа</span>'
          : `<button class="small primary" data-act="accept" data-id="${g.id}">Принять</button><button class="small" data-act="decline" data-id="${g.id}">Нет</button>`)
        : `<button class="small${wait ? ' primary' : ''}" data-act="open" data-id="${g.id}">${wait ? 'Твой ход' : 'Открыть'}</button>`;
      return `<div class="person"><div class="grow"><b>с ${name(other)}</b><div class="tag">против ${esc(BOTS[g.state.bot]?.name || 'бота')}</div></div>${btn}</div>`;
    }).join('');
    const fr = friends.filter((f) => f.status === 'friend')
      .map((f) => `<div class="person"><div class="grow"><b>${esc(f.username)}</b></div><button class="small" data-act="invite" data-id="${f.id}">Позвать</button></div>`).join('');
    box.innerHTML = (rows ? `<p>Партии и приглашения</p>${rows}` : '') + (fr ? `<p>Позвать друга</p>${fr}` : '<p>Сначала добавь друзей во вкладке «Друзья».</p>');
    box.classList.remove('muted', 'small-text');
  } catch (e) {
    box.textContent = /mod_games/.test(e.message) ? 'Сетевая игра не включена в базе: нужен SQL из supabase/mods.sql.' : e.message;
  }
}

async function onMenuClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const { act, id } = b.dataset;
  b.disabled = true;
  try {
    if (act === 'invite') {
      const side = [...$('coop-color').children].find((x) => x.classList.contains('on'))?.dataset.v || 'w';
      cloud.notify((await cloud.modInvite(id, 'w', C.newCoop($('coop-bot').value, side))).id, 'invite');
      return showCoopMenu();
    }
    if (act === 'decline') { await cloud.modRespond(id, false); return showCoopMenu(); }
    if (act === 'accept') { await cloud.modRespond(id, true); return open(id); }
    if (act === 'open') return open(id);
  } catch (err) {
    b.disabled = false;
    alert(err.message);
  }
}

async function open(id) {
  const row = await cloud.modGame(id);
  const other = row.white === cloud.me.id ? row.black : row.white;
  const friend = (await cloud.friends()).find((f) => f.id === other)?.username || 'Друг';
  cur = { id, version: row.version, status: row.status, st: row.state, friend, other };
  D.showTab('coop');
  if (!cg) {
    freshBounds($('coop-board'), () => cg);
    cg = Chessground($('coop-board'), {
      coordinates: true, autoCastle: true, animation: { duration: 200 },
      highlight: { lastMove: true, check: true },
      movable: { free: false, showDests: true, events: { after: onUserMove } },
      draggable: { showGhost: true }, drawable: { enabled: false },
    });
  }
  render();
  cg.redrawAll();
  startPoll();
  maybeBot();
}

// ---------- доска ----------
function render() {
  if (!cur || !cg) return;
  const st = cur.st;
  const chess = C.position(st);
  const me = cloud.me.id;
  const mine = st.props[me];
  const his = st.props[cur.other];
  const canMove = !st.result && cur.status === 'active' && chess.turn() === st.side;
  const dests = new Map();
  if (canMove) for (const m of chess.moves({ verbose: true })) { if (!dests.has(m.from)) dests.set(m.from, []); dests.get(m.from).push(m.to); }
  const last = chess.history({ verbose: true }).at(-1);
  const arrow = (san, brush) => { const m = san && new Chess(chess.fen()).move(san); return m ? [{ orig: m.from, dest: m.to, brush }] : []; };
  cg.set({
    orientation: colorName(st.side),
    fen: chess.fen(),
    turnColor: colorName(chess.turn()),
    lastMove: last ? [last.from, last.to] : undefined,
    check: chess.inCheck() ? colorName(chess.turn()) : false,
    movable: { color: colorName(st.side), dests },
    drawable: { autoShapes: canMove ? [...arrow(mine, 'green'), ...arrow(his, 'blue')] : [] },
  });
  $('coop-top-name').textContent = BOTS[st.bot]?.name || 'Бот';
  $('coop-ava-top').textContent = (BOTS[st.bot]?.name || 'Б')[0];
  $('coop-me-name').textContent = `${cloud.me.username} и ${cur.friend}`;
  $('coop-status').textContent = statusText(chess);
  const differ = canMove && mine && his && mine !== his;
  $('coop-accept').hidden = !differ;
  $('coop-accept').textContent = `Играем ход друга: ${his}`;
  $('coop-resign').disabled = !!st.result || cur.status !== 'active';
  $('coop-moves').textContent = C.movesText(st.moves);
  $('coop-chat').innerHTML = st.chat.slice(-30).map((m) => `<p><b>${m.u === me ? 'Ты' : esc(cur.friend)}:</b> ${esc(m.t)}</p>`).join('') || '<p class="muted">Объясняйте здесь, почему ваш ход лучше.</p>';
  $('coop-chat').scrollTop = 1e6;
}

function statusText(chess) {
  const st = cur.st;
  if (st.result) return st.result.winner == null ? `Ничья: ${st.result.reason}` : `${st.result.winner === st.side ? 'Победа' : 'Поражение'}: ${st.result.reason}`;
  if (cur.status === 'invite') return 'Ждём, пока друг примет приглашение';
  if (chess.turn() !== st.side) return 'Бот думает…';
  const mine = st.props[cloud.me.id];
  const his = st.props[cur.other];
  const check = chess.inCheck() ? 'Шах! ' : '';
  if (!mine && !his) return check + 'Предложи ход: сделай его на доске';
  if (!mine) return check + `${cur.friend} предложил ход. Твой вариант?`;
  if (!his) return check + `Твой ход ${mine}. Ждём ${cur.friend}`;
  return check + `Разошлись: ты ${mine}, ${cur.friend} ${his}. Обсудите в чате, смените ход или примите ход друга`;
}

async function onUserMove(from, to) {
  const chess = C.position(cur.st);
  const cands = chess.moves({ verbose: true }).filter((m) => m.from === from && m.to === to);
  if (!cands.length) return render();
  let m = cands[0];
  if (cands.some((x) => x.promotion)) {
    const p = await D.askPromotion(chess.turn());
    if (!p) return render();
    m = cands.find((x) => x.promotion === p);
  }
  mutate((s) => C.propose(s, cloud.me.id, m.san));
}

function sendChat() {
  const t = $('coop-msg').value.trim().slice(0, 300);
  if (!t || !cur) return;
  $('coop-msg').value = '';
  mutate((s) => C.chat(s, cloud.me.id, t), 'chat');
}

// Изменение через свежую версию с сервера: двое могут писать одновременно
async function mutate(fn, reason = 'move') {
  const c = cur;
  for (let i = 0; i < 4 && c === cur; i++) {
    try {
      const row = await cloud.modGame(c.id);
      const next = fn(row.state);
      if (!next) { apply(row); return; }
      apply(await cloud.modSave(c.id, row.version, next));
      cloud.notify(c.id, reason);
      maybeBot();
      return;
    } catch (e) {
      if (!/Позиция изменилась/.test(e.message)) { $('coop-status').textContent = e.message; return render(); }
    }
  }
}

function apply(row) {
  if (!cur || row.id !== cur.id) return;
  const before = cur.st.moves.length;
  cur.version = row.version;
  cur.status = row.status;
  cur.st = row.state;
  if (cur.st.moves.length > before && D.sound()) {
    const c = C.position(cur.st);
    D.feedback(c.history({ verbose: true }).at(-1) || {});
  }
  render();
  if (cur.st.result) { stopPoll(); D.played(); }
}

// Ход бота считает любой из двоих; кто сохранил первым, того ход и остался
async function maybeBot() {
  const c = cur;
  if (!c || botBusy || c.st.result || c.status !== 'active') return;
  const chess = C.position(c.st);
  if (chess.turn() === c.st.side) return;
  botBusy = true;
  try {
    const bot = BOTS[c.st.bot] || BOTS[DEFAULT_BOT];
    let uci;
    if (bot.random && Math.random() < bot.random) { const ms = chess.moves({ verbose: true }); const m = ms[Math.floor(Math.random() * ms.length)]; uci = m.from + m.to + (m.promotion || ''); }
    else uci = (await D.engine.search(chess.fen(), { skill: bot.skill ?? 20, elo: bot.uciElo || null, movetime: bot.movetime })).uci;
    if (c !== cur || !uci) return;
    await mutate((s) => C.botMove(s, uci));
  } catch (e) {
    $('coop-status').textContent = 'Ошибка движка: ' + e.message;
  } finally {
    botBusy = false;
  }
}

function startPoll() {
  stopPoll();
  poll = setInterval(async () => {
    if ($('scr-coop').hidden || !cur) return stopPoll();
    try {
      const row = await cloud.modGame(cur.id);
      if (row.version !== cur.version || row.status !== cur.status) apply(row);
      maybeBot();
    } catch { /* нет связи */ }
  }, 2500);
}
function stopPoll() { clearInterval(poll); poll = 0; }

// ---------- уведомления: друг предложил ход или пора ходить, а приложение свёрнуто ----------
async function checkTurns() {
  if (!cloud.me || !document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    for (const g of coopOnly(await cloud.modGames())) {
      if (g.status !== 'active' || !C.needsMe(g.state, cloud.me.id)) continue;
      const key = g.state.moves.length + ':' + Object.keys(g.state.props).length;
      if (seen.get(g.id) === key) continue;
      seen.set(g.id, key);
      const reg = await navigator.serviceWorker?.getRegistration();
      const body = Object.keys(g.state.props).length ? 'Друг предложил ход. Твоя очередь.' : 'Бот сходил. Предложи ход.';
      if (reg) reg.showNotification('Вдвоём против бота', { body, tag: 'coop-' + g.id, icon: './icons/icon-180.png' });
      else new Notification('Вдвоём против бота', { body });
    }
  } catch { /* нет связи */ }
}
