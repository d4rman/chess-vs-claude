// Экран модового режима: доска со скиллами, игра с ботом, вдвоём и с другом по сети
import { Chessground } from 'chessground';
import { freshBounds } from './cgbounds.js';
import { Chess } from 'chess.js';
import { BOTS, DEFAULT_BOT } from './config.js';
import * as M from './mods.js';
import { botAction, applyAction } from './mods-bot.js';
import * as cloud from './cloud.js';
import { enablePush } from './push.js';

const $ = (id) => document.getElementById(id);
const KEY = 'chess.mod';
const ROLE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const colorName = (c) => (c === 'w' ? 'white' : 'black');
const opp = (c) => (c === 'w' ? 'b' : 'w');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let D; // {showTab, engine, sound(), feedback(m), askPromotion(color), played()}
let cg = null;
// game: {mode:'bot'|'local'|'net', st, player, bot, net:{id, version, oppName}}
let game = (() => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } })();
let pick = null; // выбор клеток для скилла: {skill, step, squares, chosen:[], kind}
let busy = false;
let token = 0;
let poll = 0;

const persist = () => { if (game?.mode !== 'net') localStorage.setItem(KEY, JSON.stringify(game)); };
const side = () => (game.mode === 'local' ? M.turn(game.st) : game.player);
const myTurn = () => !game.st.result && !busy && M.turn(game.st) === side() && (game.mode !== 'net' || game.net.status === 'active');

export function initMods(deps) {
  D = deps;
  $('mod-back').onclick = () => showModMenu();
  $('mod-cancel').onclick = () => { pick = null; render(); };
  $('mod-resign').onclick = resign;
  $('mod-rules-btn').onclick = () => { $('mod-rules').hidden = !$('mod-rules').hidden; };
  $('mod-skills').onclick = (e) => { const s = e.target.closest('[data-skill]')?.dataset.skill; if (s) startSkill(s); };
  $('mod-revive').onclick = (e) => { const k = e.target.closest('[data-kind]')?.dataset.kind; if (k) chooseRevive(k); };
  $('scr-modmenu').onclick = onMenuClick;
  $('mod-rules').innerHTML = Object.values(M.SKILLS).map((s) => `<p><b>${s.name}</b> · ${costText(s.cost)}<br><span class="muted">${s.about}</span></p>`).join('')
    + '<p class="muted">Взятые фигуры соперника копятся и тратятся на скиллы, каждая один раз. Скилл занимает ход. Фигуры, погибшие от скилла, в копилку не идут.</p>';
}

const costText = (cost) => Object.entries(cost).map(([t, n]) => `${n > 1 ? n + ' ' : ''}${{ p: n > 1 ? 'пешки' : 'пешка', n: 'конь', b: 'слон', q: 'ферзь' }[t]}`).join(' + ');
const pieceIcon = (t, c) => `<span class="cg-wrap"><piece class="${ROLE[t]} ${colorName(c)}"></piece></span>`;

// ---------- меню ----------
export async function showModMenu() {
  stopPoll();
  D.showTab('modmenu');
  const live = game && !game.st.result && game.mode !== 'net';
  const bots = Object.entries(BOTS).map(([k, b]) => `<option value="${k}"${k === (game?.bot || DEFAULT_BOT) ? ' selected' : ''}>${esc(b.name)} (${b.elo})</option>`).join('');
  $('scr-modmenu').innerHTML = `<button class="link" id="mod-menu-back">‹ Главная</button>
    <h1>Мод: шахматы со скиллами</h1>
    <p class="muted small-text">Забирай фигуры соперника и трать их на скиллы: портал, связь, обмен, возрождение.</p>
    ${live ? `<button class="card home-continue" data-act="continue"><b>Продолжить</b><span class="muted small-text">${game.mode === 'local' ? 'вдвоём' : esc(BOTS[game.bot]?.name || 'бот')}</span></button>` : ''}
    <div class="card"><b>С ботом</b>
      <label class="field">Соперник <select id="mod-bot">${bots}</select></label>
      <div class="seg" id="mod-color"><button data-v="w" class="on">Белыми</button><button data-v="b">Чёрными</button><button data-v="r">Случайно</button></div>
      <div class="row"><button class="primary" data-act="bot">Играть</button></div></div>
    <div class="card"><b>Вдвоём на одном телефоне</b><div class="row"><button data-act="local">Играть</button></div></div>
    <div class="card"><b>С другом по сети</b><div id="mod-net" class="muted small-text">${cloud.me ? 'Загружаю…' : 'Войди в аккаунт во вкладке «Друзья».'}</div></div>`;
  $('mod-menu-back').onclick = () => D.showTab('home');
  $('mod-color').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) for (const x of $('mod-color').children) x.classList.toggle('on', x === b); };
  if (cloud.me) { renderNet(); enablePush(); }
}

async function renderNet() {
  const box = $('mod-net');
  try {
    const [friends, games] = await Promise.all([cloud.friends(), cloud.modGames().then((r) => r.filter((g) => g.state?.kind !== 'coop'))]);
    const name = (id) => esc(friends.find((f) => f.id === id)?.username || 'друг');
    const mine = (g) => (g.white === cloud.me.id ? 'w' : 'b');
    const rows = games.map((g) => {
      const other = g.white === cloud.me.id ? g.black : g.white;
      const turnMine = g.status === 'active' && M.turn(g.state) === mine(g);
      const btn = g.status === 'invite'
        ? (g.created_by === cloud.me.id ? '<span class="muted">ждём ответа</span>'
          : `<button class="small primary" data-act="accept" data-id="${g.id}">Принять</button><button class="small" data-act="decline" data-id="${g.id}">Нет</button>`)
        : `<button class="small${turnMine ? ' primary' : ''}" data-act="open" data-id="${g.id}">${turnMine ? 'Твой ход' : 'Открыть'}</button>`;
      return `<div class="person"><div class="grow"><b>${name(other)}</b><div class="tag">${g.status === 'invite' ? 'вызов' : 'ты играешь ' + (mine(g) === 'w' ? 'белыми' : 'чёрными')}</div></div>${btn}</div>`;
    }).join('');
    const fr = friends.filter((f) => f.status === 'friend')
      .map((f) => `<div class="person"><div class="grow"><b>${esc(f.username)}</b></div><button class="small" data-act="invite" data-id="${f.id}">Вызвать</button></div>`).join('');
    box.innerHTML = (rows ? `<p>Партии и вызовы</p>${rows}` : '') + (fr ? `<p>Вызвать друга</p>${fr}` : '<p>Сначала добавь друзей во вкладке «Друзья».</p>');
    box.classList.remove('muted', 'small-text');
  } catch (e) {
    box.textContent = /mod_games/.test(e.message) ? 'Сетевая игра ещё не включена в базе: нужен SQL из supabase/mods.sql.' : e.message;
  }
}

async function onMenuClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  const id = b.dataset.id;
  try {
    if (act === 'continue') return openBoard();
    if (act === 'bot') {
      let c = [...$('mod-color').children].find((x) => x.classList.contains('on'))?.dataset.v || 'w';
      if (c === 'r') c = Math.random() < 0.5 ? 'w' : 'b';
      game = { mode: 'bot', st: M.newModGame(), player: c, bot: $('mod-bot').value };
      persist();
      return openBoard();
    }
    if (act === 'local') { game = { mode: 'local', st: M.newModGame(), player: 'w' }; persist(); return openBoard(); }
    b.disabled = true;
    if (act === 'invite') { cloud.notify((await cloud.modInvite(id, Math.random() < 0.5 ? 'w' : 'b', M.newModGame())).id, 'invite'); return renderNet(); }
    if (act === 'decline') { await cloud.modRespond(id, false); return renderNet(); }
    if (act === 'accept') { await cloud.modRespond(id, true); return openNet(id); }
    if (act === 'open') return openNet(id);
  } catch (err) {
    b.disabled = false;
    alert(err.message);
  }
}

async function openNet(id) {
  const row = await cloud.modGame(id);
  game = { mode: 'net', st: row.state, player: row.white === cloud.me.id ? 'w' : 'b', net: { id, version: row.version, status: row.status, oppName: '' } };
  const other = row.white === cloud.me.id ? row.black : row.white;
  game.net.oppName = (await cloud.friends()).find((f) => f.id === other)?.username || 'Друг';
  openBoard();
}

function openBoard() {
  pick = null;
  busy = false;
  token++;
  D.showTab('mod');
  if (!cg) {
    freshBounds($('mod-board'), () => cg);
    cg = Chessground($('mod-board'), {
      coordinates: true,
      autoCastle: true,
      animation: { duration: 200 },
      highlight: { lastMove: true, check: true },
      movable: { free: false, showDests: true, events: { after: onUserMove } },
      draggable: { showGhost: true },
      drawable: { enabled: false },
      events: { select: onSelect },
    });
  }
  render();
  cg.redrawAll();
  afterTurn();
}

// ---------- доска ----------
function dests() {
  const map = new Map();
  for (const m of M.legalMoves(game.st)) { if (!map.has(m.from)) map.set(m.from, []); if (!map.get(m.from).includes(m.to)) map.get(m.from).push(m.to); }
  return map;
}

function render() {
  if (!game || !cg) return;
  const st = game.st;
  const s = side();
  const chess = new Chess(st.fen, { skipValidation: true });
  const custom = new Map();
  for (const p of st.portals) { custom.set(p.a, 'portal-a'); custom.set(p.b, 'portal-b'); }
  for (const l of st.links) { custom.set(l.w, 'linked'); custom.set(l.b, 'linked'); }
  if (pick) for (const q of pick.squares) custom.set(q, pick.chosen.includes(q) ? 'picked' : 'pick');
  for (const q of pick?.chosen || []) custom.set(q, 'picked');
  const shapes = [
    ...st.portals.map((p) => ({ orig: p.a, dest: p.b, brush: p.side === s ? 'paleBlue' : 'paleRed' })),
    ...st.links.map((l) => ({ orig: l.w, dest: l.b, brush: 'paleGrey' })),
  ];
  cg.set({
    orientation: colorName(s),
    fen: st.fen.split(' ')[0],
    turnColor: colorName(M.turn(st)),
    lastMove: st.last?.from ? [st.last.from, st.last.to] : undefined,
    check: chess.inCheck() ? colorName(M.turn(st)) : false,
    movable: { color: colorName(s), dests: myTurn() && !pick ? dests() : new Map() },
    highlight: { custom },
    drawable: { autoShapes: shapes },
  });
  $('mod-board').classList.toggle('dim', !!pick);

  const top = opp(s);
  const name = (c) => game.mode === 'local' ? (c === 'w' ? 'Белые' : 'Чёрные')
    : c === game.player ? (cloud.me?.username || 'Вы') : game.mode === 'net' ? game.net.oppName : BOTS[game.bot]?.name || 'Бот';
  $('mod-top-name').textContent = name(top);
  $('mod-me-name').textContent = name(s);
  $('mod-ava-top').textContent = name(top)[0].toUpperCase();
  $('mod-ava-me').textContent = name(s)[0].toUpperCase();
  $('mod-top-bank').innerHTML = bankHtml(top);
  $('mod-me-bank').innerHTML = bankHtml(s);

  const mine = myTurn();
  $('mod-skills').innerHTML = Object.entries(M.SKILLS).map(([k, sk]) =>
    `<button data-skill="${k}" class="${pick?.skill === k ? 'on' : ''}"${mine && !pick && M.canPay(st, s, k) ? '' : ' disabled'}><b>${sk.name}</b><span>${costText(sk.cost)}</span></button>`).join('');
  $('mod-cancel').hidden = !pick;
  $('mod-revive').hidden = !(pick?.skill === 'revive' && pick.step === 0);
  if (!$('mod-revive').hidden) {
    const sq = M.reviveSquares(st);
    for (const b of $('mod-revive').children) b.disabled = (sq[b.dataset.kind] || []).length < (b.dataset.kind === 'p' ? 2 : 1);
  }
  $('mod-resign').disabled = !!st.result || game.mode === 'net' && game.net.status !== 'active';
  $('mod-status').textContent = statusText();
}

function bankHtml(c) {
  const b = game.st.bank[c];
  const items = Object.entries(b).filter(([, n]) => n > 0).map(([t, n]) => `<span class="bank-item">${pieceIcon(t, opp(c))}${n > 1 ? '×' + n : ''}</span>`);
  return items.join('') || '<span class="muted">пока ничего не взято</span>';
}

function statusText() {
  const st = game.st;
  if (st.result) {
    const who = st.result.winner == null ? 'Ничья' : game.mode === 'local' ? (st.result.winner === 'w' ? 'Победили белые' : 'Победили чёрные') : st.result.winner === game.player ? 'Победа' : 'Поражение';
    return `${who}: ${st.result.reason}`;
  }
  if (pick) return pickHint();
  if (game.mode === 'net' && game.net.status === 'invite') return 'Ждём, пока друг примет вызов';
  const check = new Chess(st.fen, { skipValidation: true }).inCheck() ? '. Шах!' : '';
  if (busy) return 'Соперник думает…';
  const used = st.last?.skill ? `${st.last.side === 'w' ? 'Белые' : 'Чёрные'} применили «${M.SKILLS[st.last.skill].name}». ` : st.last?.portal ? 'Прыжок через портал. ' : '';
  if (game.mode === 'local') return used + (M.turn(st) === 'w' ? 'Ход белых' : 'Ход чёрных') + check;
  return used + (M.turn(st) === game.player ? 'Твой ход' : 'Ход соперника') + check;
}

function pickHint() {
  const { skill, step } = pick;
  if (skill === 'portal') return step === 0 ? 'Портал: выбери первую клетку' : 'Портал: выбери вторую клетку, куда прыгнуть';
  if (skill === 'link') return step === 0 ? 'Связь: выбери свою фигуру' : 'Связь: выбери фигуру соперника';
  if (skill === 'swap') return step === 0 ? 'Обмен: выбери одну из трёх своих фигур' : 'Обмен: выбери одну из трёх фигур соперника';
  return step === 0 ? 'Возрождение: что поставить?' : pick.kind === 'p' ? 'Выбери две клетки для пешек' : 'Выбери клетку';
}

// ---------- скиллы ----------
function startSkill(skill) {
  if (!myTurn()) return;
  const st = game.st;
  pick = { skill, step: 0, squares: [], chosen: [] };
  if (skill === 'portal') pick.squares = M.portalSquares(st);
  if (skill === 'link') pick.squares = M.linkSquares(st);
  if (skill === 'swap') pick.squares = M.swapOffer(st);
  if (!pick.squares.length && skill !== 'revive') { pick = null; render(); $('mod-status').textContent = 'Сейчас этот скилл не на что применить'; return; }
  render();
}

function chooseRevive(kind) {
  pick = { skill: 'revive', step: 1, kind, squares: M.reviveSquares(game.st)[kind], chosen: [] };
  render();
}

function onSelect(sq) {
  if (!pick || !pick.squares.includes(sq)) return;
  const st = game.st;
  const { skill } = pick;
  if (skill === 'revive') {
    if (pick.chosen.includes(sq)) pick.chosen = pick.chosen.filter((q) => q !== sq);
    else pick.chosen.push(sq);
    if (pick.chosen.length === (pick.kind === 'p' ? 2 : 1)) return commit({ type: 'revive', kind: pick.kind, squares: pick.chosen });
    return render();
  }
  if (pick.step === 0) {
    pick.chosen = [sq];
    pick.step = 1;
    pick.squares = skill === 'portal' ? M.portalSquares(st, sq) : skill === 'link' ? M.linkSquares(st, sq) : M.swapTargets(st, sq);
    return render();
  }
  const a = pick.chosen[0];
  commit(skill === 'portal' ? { type: 'portal', a, b: sq } : skill === 'link' ? { type: 'link', mine: a, theirs: sq } : { type: 'swap', a, b: sq });
}

async function onUserMove(from, to) {
  const cands = M.legalMoves(game.st).filter((m) => m.from === from && m.to === to);
  if (!cands.length) return render();
  let mv = cands.find((m) => !m.portal && !m.promotion) || cands.find((m) => m.portal);
  if (cands.some((m) => m.promotion)) {
    const p = await D.askPromotion(M.turn(game.st));
    if (!p) return render();
    mv = cands.find((m) => m.promotion === p);
  }
  commit({ type: 'move', mv });
}

function commit(act) {
  const next = applyAction(game.st, act);
  pick = null;
  if (!next) { render(); $('mod-status').textContent = 'Так нельзя: король останется под ударом'; return; }
  const prev = game.st;
  game.st = next;
  persist();
  feedback(next);
  render();
  if (game.mode === 'net') pushNet(prev);
  afterTurn();
}

function feedback(st) {
  if (!D.sound()) return;
  const check = new Chess(st.fen, { skipValidation: true }).inCheck();
  D.feedback({ san: check ? '+' : '', captured: st.last?.captured });
}

function afterTurn() {
  if (game.st.result) { D.played(); stopPoll(); return; }
  if (game.mode === 'bot' && M.turn(game.st) !== game.player) botTurn();
  if (game.mode === 'net') startPoll();
}

async function botTurn() {
  const my = ++token;
  busy = true;
  render();
  const bot = BOTS[game.bot] || BOTS[DEFAULT_BOT];
  try {
    const act = await botAction(game.st, {
      search: (fen, { multipv }) => D.engine.search(fen, { skill: bot.skill ?? 20, elo: bot.uciElo || null, movetime: bot.movetime, multipv }),
      evaluate: (fen) => D.engine.evaluate(fen, 120),
      random: bot.random,
    });
    if (my !== token) return;
    busy = false;
    if (act) commit(act);
  } catch (e) {
    if (my !== token) return;
    busy = false;
    render();
    $('mod-status').textContent = 'Ошибка движка: ' + e.message;
  }
}

function resign() {
  if (!game || game.st.result || !confirm('Сдаться?')) return;
  const loser = game.mode === 'local' ? M.turn(game.st) : game.player;
  const prev = game.st;
  game.st = { ...game.st, result: { winner: opp(loser), reason: 'сдача' } };
  token++;
  busy = false;
  persist();
  render();
  if (game.mode === 'net') pushNet(prev);
  D.played();
}

// ---------- сеть ----------
async function pushNet(prev) {
  const g = game;
  try {
    const row = await cloud.modSave(g.net.id, g.net.version, g.st);
    g.net.version = row.version;
    g.net.status = row.status;
    cloud.notify(g.net.id);
  } catch (e) {
    // соперник успел раньше или нет связи: откатываемся к серверу
    g.st = prev;
    $('mod-status').textContent = e.message;
    await refreshNet();
  }
}

async function refreshNet() {
  if (game?.mode !== 'net') return;
  const g = game;
  try {
    const row = await cloud.modGame(g.net.id);
    if (g !== game || row.version === g.net.version && row.status === g.net.status) return;
    g.net.version = row.version;
    g.net.status = row.status;
    g.st = row.state;
    feedback(g.st);
    render();
    if (g.st.result) { D.played(); stopPoll(); }
  } catch { /* нет связи: попробуем в следующий раз */ }
}

function startPoll() {
  stopPoll();
  poll = setInterval(() => {
    if ($('scr-mod').hidden || game?.mode !== 'net') return stopPoll();
    if (M.turn(game.st) !== game.player || game.net.status !== 'active') refreshNet();
  }, 2500);
}
function stopPoll() { clearInterval(poll); poll = 0; }
