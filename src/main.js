import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.brown.css';
import 'chessground/assets/chessground.cburnett.css';
import './style.css';
import { Chessground } from 'chessground';
import { freshBounds } from './cgbounds.js';
import { Chess } from 'chess.js';
import { SF_LEVELS, BOTS, DEFAULT_BOT, BOARD_THEMES, PIECE_SETS, ENGINE_URL, EVAL_MOVETIME, ANALYSIS_MOVETIME } from './config.js';
import { OPENINGS } from './openings.js';
import * as Coach from './coach.js';
import * as Clock from './clock.js';
import * as Rk from './ranked.js';
import * as Twin from './twin.js';
import * as Ch from './character.js';
import * as Aw from './awards.js';
import * as Sync from './sync.js';
import * as L from './logic.js';
import * as R from './review.js';
import * as V from './void.js';
import * as Cg from './challenge.js';
import { Engine } from './engine.js';
import { moveFeedback, unlockAudio } from './feedback.js';
import * as P from './puzzles.js';
import { parseImportedPgn, fetchChesscomGames } from './importgame.js';
import * as cloud from './cloud.js';
import { initSocial, renderProfile, renderFriends } from './social.js';
import { initOpenings, showList as showOpenings, setProgress, learnOpening } from './openings-ui.js';
import * as A from './achievements.js';
import { initMods, showModMenu } from './mod-ui.js';
import { initCoop, showCoopMenu } from './coop.js';

const $ = (id) => document.getElementById(id);
const K = { settings: 'chess.settings', game: 'chess.game', history: 'chess.history', puzzles: 'chess.puzzles', pzGame: 'chess.pzgame', ach: 'chess.ach', ranked: 'chess.ranked', streak: 'chess.streak', openings: 'chess.openings', equal: 'chess.equal', challenge: 'chess.challenge' };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

// режим «Против Claude» и ключ API убраны: стираем ключ и счётчик токенов, оставшиеся с прошлых версий
localStorage.removeItem('chess.apiKey');
localStorage.removeItem('chess.totals');
const settings = {
  evalBar: true, sound: true,
  chesscomUser: '', mode: 'stockfish', sfLevel: 'medium', elo: 1800, color: 'w',
  bot: DEFAULT_BOT, kind: 'play', train: 'italian', botOpenings: [], time: 'none', localW: '', localB: '', character: 'normal', premoves: true, liveAnalysis: true,
  theme: { preset: 'green', light: '#ebecd0', dark: '#739552' },
  pieces: 'cburnett',
  ...load(K.settings, {}),
};
if (settings.mode === 'claude') settings.mode = 'stockfish';
let ranked = { ...Rk.newState(), ...load(K.ranked, {}) };
let equal = load(K.equal, null) || Rk.newEqual(ranked.rating);
let streak = { ...Aw.newStreak(), ...load(K.streak, {}) };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- тема доски ----------
function applyTheme() {
  const t = settings.theme || {};
  const p = BOARD_THEMES[t.preset] || BOARD_THEMES.green;
  const light = t.preset === 'custom' ? t.light : p.light;
  const dark = t.preset === 'custom' ? t.dark : p.dark;
  let d = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2) d += `M${x} ${y}h1v1H${x}z`;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8' shape-rendering='crispEdges'><path fill='${dark}' d='${d}'/></svg>`;
  const s = document.documentElement.style;
  s.setProperty('--sq-light', light);
  s.setProperty('--sq-dark', dark);
  s.setProperty('--board-img', `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
}
applyTheme();

function applyPieces() {
  let el = document.getElementById('piece-css');
  if (!el) { el = document.createElement('style'); el.id = 'piece-css'; document.head.append(el); }
  const set = PIECE_SETS[settings.pieces] ? settings.pieces : 'cburnett';
  if (set === 'cburnett') { el.textContent = ''; return; }
  const roles = { pawn: 'P', knight: 'N', bishop: 'B', rook: 'R', queen: 'Q', king: 'K' };
  const base = `${import.meta.env.BASE_URL}pieces/${set}/`;
  el.textContent = Object.entries(roles).flatMap(([r, l]) => [['white', 'w'], ['black', 'b']].map(([c, w]) =>
    `.cg-wrap piece.${r}.${c}{background-image:url('${base}${w}${l}.svg')}`)).join('');
}
applyPieces();
let game = load(K.game, null);
if (game?.mode === 'claude' && !game.result) { game = null; localStorage.removeItem(K.game); } // недоигранная партия с Claude
if (game?.mode === 'puzzle') { save(K.pzGame, game); game = null; localStorage.removeItem(K.game); } // до версии с вкладками
let boardTab = 'game'; // что на доске: партия или задача, у каждой свой слот в localStorage
const pz = { rating: 1500, solved: 0, failed: 0, streak: 0, seen: [], ...load(K.puzzles, {}) };
let puzzles = null; // [[fen, 'ходы uci', рейтинг]], грузится при первой задаче
let token = 0; // растёт при каждом изменении партии: устаревшие ответы ИИ отбрасываются
let busy = false;
const evalCache = new Map(); // fen -> оценка за белых
const engine = new Engine(ENGINE_URL);

const persist = () => save(game?.mode === 'puzzle' ? K.pzGame : K.game, game);
const saveSettings = () => { settings.savedAt = Date.now(); save(K.settings, settings); queueMicrotask(pushSync); };
const current = () => L.replay(game.moves, game.fen);
const opponentLabel = (g) => g.mode === 'local' ? 'Партия вдвоём' : g.mode === 'claude'
  ? 'Claude' // старые партии из истории
  : g.ranked ? `${g.ranked.name} (${g.ranked.elo})`
  : g.twin ? `${g.twin.name} (${g.twin.elo})`
  : g.challenge ? `Челлендж · бот (${g.challenge.elo})`
  : g.bot ? `${BOTS[g.bot].name} (${BOTS[g.bot].elo})`
  : `Stockfish ${g.level === 'elo' ? 'Elo ' + g.elo : SF_LEVELS[g.level].label}`;
const openingOf = (id) => OPENINGS.find((o) => o.id === id);
const turnOf = (g) => ((g.fen?.split(' ')[1] === 'b') !== (g.moves.length % 2 === 1) ? 'b' : 'w');
const undoneMoves = (g) => (g.mode === 'local' ? g.moves.slice(0, -1) : L.undoForPlayer(g.moves, g.player));
const localOp = (g, s) => (g.local?.[s] ? `подсказки: ${openingOf(g.local[s])?.name}` : '');
const randomMove = (chess) => { const m = chess.moves(); return m[Math.floor(Math.random() * m.length)]; };

// ---------- доска ----------
freshBounds($('board'), () => cg);
const cg = Chessground($('board'), {
  coordinates: true,
  autoCastle: true,
  animation: { duration: 200 },
  highlight: { lastMove: true, check: true },
  movable: { free: false, showDests: true, events: { after: onUserMove } },
  premovable: { enabled: settings.premoves },
  draggable: { showGhost: true },
  drawable: { enabled: false },
});

// Что показано на доске: партия из истории (review) или текущая; viewPly = номер полухода при просмотре
let viewPly = null;
let bestView = null; // номер полухода, вместо которого на доске показан лучший ход движка
let bestLine = null; // {ply, sans: вариант движка с лучшего хода, step: сколько ходов варианта на доске}
// «Проверить свой вариант» в разборе: свои ходы за обе стороны от позиции перед ходом ply, движок оценивает каждую позицию
let sandbox = null; // {ply, moves: [san], info: {fen, cp (за белых), best (san) | null} | null}
const sandboxChess = (g) => { const c = L.replay(g.moves.slice(0, sandbox.ply), g.fen); for (const m of sandbox.moves) c.move(m); return c; };
let review = null;
const shown = () => review || game;
const shownPly = () => viewPly ?? shown().moves.length;
const displayed = () => L.replay(shown().moves.slice(0, shownPly()), shown().fen);

function render() {
  const g = shown();
  if (!g) { // нет партии: пустая доска до выбора в «Новой»
    cg.set({ fen: 'start', lastMove: undefined, check: false, movable: { dests: new Map() }, drawable: { autoShapes: [] } });
    $('matchup').textContent = 'Соперник';
    $('sub-top').textContent = '';
    $('status').textContent = 'Нажмите «Новая», чтобы начать';
    for (const id of ['btn-undo', 'btn-resign', 'btn-hint']) $(id).disabled = true;
    for (const id of ['puzzle-bar', 'review-bar', 'review-top', 'review-summary', 'comment']) $(id).hidden = true;
    $('moves').innerHTML = '';
    renderMaterial(null);
    renderClocks();
    return;
  }
  const full = L.replay(g.moves, g.fen);
  const hist = full.history({ verbose: true });
  const ply = shownPly();
  let chess = ply === g.moves.length ? full : displayed();
  let last = hist[ply - 1];
  // «Показать лучший» или «Почему блестящий»: у блестящего первый ход варианта = ход партии
  const bestSan = bestView === ply && (review || g.result) ? g.analysis?.best[ply - 1] || (bestLine?.ply === ply && bestLine.brill && bestLine.sans[0]) : null;
  if (bestSan) { // «Показать лучший»: позиция до хода плюс ход движка и, если посчитан, его вариант
    chess = L.replay(g.moves.slice(0, ply - 1), g.fen);
    const line = bestLine?.ply === ply ? bestLine.sans.slice(0, bestLine.step) : [bestSan];
    for (const s of line) last = chess.move(s);
  }
  if (sandbox) {
    chess = sandboxChess(g);
    const h = chess.history({ verbose: true });
    last = h.length ? h.at(-1) : undefined;
  }
  const live = !review && ply === g.moves.length;
  const local = g.mode === 'local' && !review;
  const side = local ? chess.turn() : g.player; // вдвоём: доска повёрнута к тому, чей ход
  const myTurn = live && !g.result && !busy && chess.turn() === side;
  const flip = cg.state.orientation !== L.colorName(side);
  cg.set({
    orientation: L.colorName(side),
    fen: chess.fen(),
    turnColor: L.colorName(chess.turn()),
    lastMove: last ? [last.from, last.to] : undefined,
    check: chess.inCheck(),
    movable: sandbox ? { color: 'both', dests: L.destsOf(chess) } : { color: L.colorName(side), dests: myTurn ? L.destsOf(chess) : new Map() },
    drawable: { autoShapes: sandbox ? sandboxShapes(chess) : bestSan ? [{ orig: last.to, customSvg: { html: boardBadge(bestLine?.brill ? (bestLine.step === 1 ? 'brilliant' : 'best') : 'best') } }] : shapes(g, ply, chess.fen(), live) },
  });
  if (flip) cg.redrawAll(); // иначе после переворота стрелки рисуются со старыми координатами

  const puzzle = !review && g.mode === 'puzzle';
  $('matchup').textContent = review ? review.opp : puzzle ? (g.kind === 'daily' ? 'Задача дня' : g.kind === 'mistake' ? 'Твоя ошибка' : `Задача, рейтинг ${g.rating}`) : local ? (side === 'w' ? 'Чёрные' : 'Белые') : opponentLabel(g);
  $('sub-top').textContent = review ? review.sub
    : puzzle ? (g.result ? '' : `Найдите ход за ${g.player === 'w' ? 'белых' : 'чёрных'}`)
    : local ? localOp(g, side === 'w' ? 'b' : 'w')
    : `Вы играете ${L.colorRu(g.player)}${g.ranked ? (g.ranked.equal ? ' · ровня' : g.ranked.placement ? ' · калибровка' : ' · рейтинговая') : g.twin ? ' · против себя' : ''}${g.character && g.character !== 'normal' ? ' · ' + Ch.CHARACTERS[g.character].label.toLowerCase() : ''}${g.training ? ` · тренировка: ${openingOf(g.training)?.name}` : ''}`;
  $('ava-top').textContent = review ? (review.opp[0] || '?').toUpperCase() : local ? (side === 'w' ? 'Ч' : 'Б') : g.ranked ? g.ranked.name[0] : g.twin ? 'Я' : g.bot ? BOTS[g.bot].name[0] : { claude: 'C', stockfish: '♞', puzzle: '♔' }[g.mode];
  const meName = local ? (side === 'w' ? 'Белые' : 'Чёрные') : review?.me || cloud.me?.username || 'Вы';
  $('me-name').textContent = meName;
  $('ava-me').textContent = meName[0].toUpperCase();
  $('cost').textContent = local ? localOp(g, side) : puzzle ? `Рейтинг ${pz.rating} · серия ${pz.streak}` : '';
  renderMaterial(puzzle ? null : chess.fen(), side);

  const st = $('status');
  st.classList.toggle('thinking', busy && !review);
  const viewing = ply < g.moves.length ? `Просмотр: ход ${ply} из ${g.moves.length}. ` : '';
  if (review) st.textContent = viewing + resultTitle(g) + ': ' + g.result.reason;
  else if (busy) st.textContent = viewing + (puzzle ? 'Ход соперника' : 'Stockfish думает');
  else if (g.result) st.textContent = puzzle ? g.result.reason : resultTitle(g) + ': ' + g.result.reason;
  else if (viewing) st.textContent = viewing + 'Нажми » чтобы вернуться';
  else if (puzzle) st.textContent = `Найдите лучший ход за ${g.player === 'w' ? 'белых' : 'чёрных'}`;
  else if (local) st.textContent = (chess.turn() === 'w' ? 'Ход белых' : 'Ход чёрных') + (chess.inCheck() ? '. Шах!' : '');
  else if (chess.turn() === g.player) st.textContent = chess.inCheck() ? 'Ваш ход. Шах!' : 'Ваш ход';
  else st.textContent = 'Ход соперника';
  renderReview(g, ply);

  const c = $('comment');
  c.hidden = !!review || !g.comment;
  if (!c.hidden) { c.textContent = g.comment.text; c.classList.toggle('random', !!g.comment.random); c.classList.toggle('tip', !!g.comment.tip); }

  $('review-bar').hidden = !review;
  $('btn-review-analyze').hidden = !review || !!review.analysis;
  $('puzzle-bar').hidden = !puzzle;
  if (!puzzle || g.kind !== 'daily') $('daily-board').hidden = true;
  else if ($('daily-board').hidden) renderDaily();
  $('btn-pz-solution').disabled = !!g.result;
  $('btn-undo').disabled = !!review || puzzle || !!g.result || !!g.clock || !!g.ranked || undoneMoves(g).length === g.moves.length;
  $('btn-resign').disabled = !!review || puzzle || !!g.result || g.moves.length === 0;
  $('btn-hint').disabled = !myTurn || !!g.ranked;
  $('nav-first').disabled = $('nav-prev').disabled = ply === 0;
  $('nav-next').disabled = $('nav-last').disabled = ply === g.moves.length;
  const [, turn, , , , no] = (g.fen || 'x w - - 0 1').split(' ');
  renderMoves(hist.map((m) => m.san), g.analysis?.cls, ply, turn === 'b' ? 1 : 0, +no);
  if (g.analysis) { barCp = g.analysis.evals[ply]; }
  renderEvalBar();
  renderClocks();
}

// Взятые фигуры и перевес под именами игроков
// Значки теми же картинками, что и фигуры на доске: символы ♟♞ на iPhone рисуются разными шрифтами
const MAT_ROLE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
function renderMaterial(fen, bottom) {
  const m = fen ? L.material(fen) : null;
  for (const [id, s] of [['mat-me', bottom], ['mat-top', bottom === 'w' ? 'b' : 'w']]) {
    const x = m?.[s];
    const piece = `<span class="cg-wrap"><piece class="%r ${s === 'w' ? 'black' : 'white'}"></piece></span>`; // взяты фигуры соперника
    const icons = x ? Object.entries(x.took).map(([t, n]) => piece.replace('%r', MAT_ROLE[t]).repeat(n)).join('') : '';
    $(id).innerHTML = icons + (x?.plus ? ` <b>+${x.plus}</b>` : '');
  }
}

// Часы: нижние принадлежат стороне внизу доски
function renderClocks() {
  const g = review ? null : game;
  const c = g?.clock;
  for (const id of ['clock-top', 'clock-me']) $(id).hidden = !c;
  if (!c) return;
  const turn = g.result ? null : turnOf(g);
  const bottom = cg.state.orientation[0];
  const now = Date.now();
  for (const [id, s] of [['clock-me', bottom], ['clock-top', bottom === 'w' ? 'b' : 'w']]) {
    const ms = turn ? Clock.left(c, s, turn, now) : c[s];
    $(id).textContent = Clock.fmt(ms);
    $(id).classList.toggle('run', turn === s && c.at != null);
    $(id).classList.toggle('low', ms < 20000);
  }
}

// Флажок: проверяем время стороны, которая ходит
setInterval(() => {
  const g = game;
  if (!g?.clock || g.result || g.clock.at == null) return;
  if (!review) renderClocks();
  const turn = turnOf(g);
  if (Clock.left(g.clock, turn, turn, Date.now()) > 0) return;
  g.clock[turn] = 0;
  const other = turn === 'w' ? 'b' : 'w';
  // shortcut: ничья только если у победителя один король; по FIDE ещё и когда мат невозможен (конь/слон), доделать при жалобах
  const lone = !current().board().flat().some((p) => p && p.color === other && p.type !== 'k');
  g.result = lone ? { winner: null, reason: 'Время вышло, у соперника нет материала для мата' } : { winner: other, reason: 'Время вышло' };
  token++;
  busy = false;
  viewPly = null;
  persist();
  render();
  finish();
}, 200);

// Стрелки: зелёная = подсказка или лучший ход вместо сыгранного; значок класса на поле хода
let hint = null; // {fen, orig, dest}
function shapes(g, ply, fen, live) {
  if (live && hint?.fen === fen) return [{ orig: hint.orig, dest: hint.dest, brush: 'green' }];
  const a = g.analysis;
  if (!a || ply === 0) return [];
  const out = [];
  const played = L.arrowOf(g.moves, ply - 1, g.moves[ply - 1]);
  if (played) out.push({ orig: played.dest, customSvg: { html: boardBadge(a.cls[ply - 1]) } });
  const best = a.best[ply - 1];
  const arrow = best && !['best', 'great', 'brilliant', 'forced'].includes(a.cls[ply - 1]) && L.arrowOf(g.moves, ply - 1, best);
  if (arrow) out.push({ orig: arrow.orig, dest: arrow.dest, brush: 'green' });
  return out;
}

// Значок в правом верхнем углу клетки (координаты customSvg: 0..100 = одна клетка от левого верхнего угла)
function boardBadge(c) {
  const m = R.CLASS_META[c];
  const fs = m.sym.length > 1 ? 15 : 19;
  return `<g transform="translate(84 16)"><circle cx="0" cy="0" r="17" fill="${m.color}" stroke="#fff" stroke-width="2.5"/><text x="0" y="0" dy="0.36em" text-anchor="middle" font-size="${fs}" font-weight="800" font-family="-apple-system,Segoe UI,sans-serif" fill="#fff">${m.sym}</text></g>`;
}

// ---------- разбор партии ----------
const GOOD = ['brilliant', 'great', 'best', 'excellent', 'good', 'forced'];
function renderReview(g, ply) {
  const a = g.analysis;
  $('review-top').hidden = !a;
  $('review-summary').hidden = !a;
  if (!a) return;
  renderGraph(a.evals, a.cls, ply);
  // ключевые моменты: зевки, ошибки, упущения и сильные находки обеих сторон
  const keys = a.cls.map((c, i) => ({ c, i })).filter(({ c }) => ['blunder', 'mistake', 'miss', 'brilliant', 'great'].includes(c));
  $('key-moments').innerHTML = keys.length
    ? '<span class="muted small-text">Ключевые моменты:</span>' + keys.map(({ c, i }) =>
      `<button class="km${i === ply - 1 ? ' on' : ''}" data-ply="${i + 1}" style="--c:${R.CLASS_META[c].color}">${Math.floor(i / 2) + 1}${i % 2 ? '…' : '.'} ${g.moves[i]} ${R.CLASS_META[c].sym}</button>`).join('')
    : '';

  const card = $('move-card');
  if (ply === 0) {
    card.innerHTML = '<div class="mc-line">Начальная позиция. Листай ходы стрелками или тапай по графику.</div>';
  } else {
    const c = a.cls[ply - 1];
    const m = R.CLASS_META[c];
    const san = g.moves[ply - 1];
    const who = (ply - 1) % 2 === (g.player === 'w' ? 0 : 1) ? (review?.me || 'Вы') : 'Соперник';
    const best = a.best[ply - 1];
    const why = bestView === ply ? [] : R.describeMove(g.moves, ply - 1, a.evals, c, best);
    const canShow = best && (review || g.result) && !['best', 'great', 'brilliant', 'forced'].includes(c); // в идущей партии доску не подменяем
    const tail = (canShow && bestView !== ply ? `<div class="mc-best">Лучший ход: <b>${best}</b></div>` : '')
      + why.map((t) => `<div class="mc-why">${t}</div>`).join('')
      + (canShow ? `<button id="btn-show-best" class="small">${bestView === ply ? 'Вернуться к ходу партии' : 'Показать лучший'}</button>` : '');
    const bl = bestLine?.ply === ply ? bestLine : null;
    const brillWhy = c === 'brilliant' && bestView === ply && bl?.brill ? brillText(bl) : '';
    const lineHtml = bestView !== ply ? '' : !bl ? '<div class="mc-why">Движок считает продолжение…</div>'
      : `<div class="mc-why">${bl.sans.map((s, j) => { const k = ply - 1 + j; return `${k % 2 === 0 ? (k / 2 + 1) + '. ' : j === 0 ? ((k + 1) / 2) + '... ' : ''}${j < bl.step ? `<b>${s}</b>` : s}`; }).join(' ')}</div>
        <div class="row"><button id="bl-prev" class="small"${bl.step > 1 ? '' : ' disabled'}>‹ Назад</button><button id="bl-next" class="small"${bl.step < bl.sans.length ? '' : ' disabled'}>Дальше ›</button></div>`;
    const head = bestView === ply && c === 'brilliant'
      ? `${R.badgeSvg('brilliant', 26)}<span><b>Почему ${san} блестящий</b></span>`
      : bestView === ply
      ? `${R.badgeSvg('best', 26)}<span><b>Вариант движка с ходом ${best}</b></span>`
      : `${R.badgeSvg(c, 26)}<span><b>${who}: ${san}</b> <span style="color:${m.color}">${m.label.toLowerCase()}</span></span><span class="mc-eval">${L.evalText(a.evals[ply])}</span>`;
    const brillBtn = c === 'brilliant' && (review || g.result) ? `<button id="btn-show-brill" class="small">${bestView === ply ? 'Вернуться к ходу партии' : 'Почему блестящий: показать вариант'}</button>` : '';
    card.innerHTML = `<div class="mc-line">${head}</div>${brillWhy}${lineHtml}${tail}${brillBtn}`;
    const bb = $('btn-show-brill');
    if (bb) bb.onclick = () => { bestView = bestView === ply ? null : ply; render(); if (bestView) loadBrillLine(g, ply); };
    const sb = $('btn-show-best');
    if (sb) sb.onclick = () => { bestView = bestView === ply ? null : ply; render(); if (bestView) loadBestLine(g, ply, best); };
    if (bl) {
      $('bl-prev').onclick = () => { bl.step--; render(); };
      $('bl-next').onclick = () => { bl.step++; render(); };
    }
    if (review || g.result) {
      card.insertAdjacentHTML('beforeend', '<button id="btn-sandbox" class="small">Проверить свой вариант</button>');
      $('btn-sandbox').onclick = () => { sandbox = { ply: ply - 1, moves: [], info: null }; bestView = null; render(); sandboxEval(); };
    }
  }
  if (sandbox) {
    const no = (k) => Math.floor(k / 2) + 1;
    const line = sandbox.moves.map((m, j) => {
      const k = sandbox.ply + j;
      return (k % 2 === 0 ? no(k) + '. ' : j === 0 ? no(k) + '... ' : '') + m;
    }).join(' ');
    const fen = sandboxChess(g).fen();
    const inf = sandbox.info?.fen === fen ? sandbox.info : null;
    card.innerHTML = `<div class="mc-line"><b>Свой вариант</b><span class="mc-eval">${inf ? L.evalText(inf.cp) : '…'}</span></div>
      <div class="mc-why">${line || 'Ходи за обе стороны: свой ход, потом ответ соперника, которого ты опасался.'}</div>
      <div class="mc-why">${!inf ? 'Движок считает…' : inf.best ? `Лучший ход здесь: <b>${inf.best}</b> (зелёная стрелка). Оценка за белых ${L.evalText(inf.cp)}.` : 'Партия окончена.'}</div>
      <div class="row"><button id="sb-back" class="small"${sandbox.moves.length ? '' : ' disabled'}>Ход назад</button><button id="sb-exit" class="small">Выйти</button></div>`;
    $('sb-back').onclick = () => { sandbox.moves.pop(); render(); sandboxEval(); };
    $('sb-exit').onclick = () => { sandbox = null; render(); };
  }

  const me = g.player;
  const op = me === 'w' ? 'b' : 'w';
  const acc = R.gameAccuracy(a.evals); // пересчёт: старые разборы хранили простое среднее
  const few = Math.floor(g.moves.length / 2) < 10;
  $('acc-me').textContent = acc[me] ?? '–';
  $('acc-op').textContent = acc[op] ?? '–';
  $('elo-me').textContent = few ? 'мало ходов для оценки' : `игра на ≈ ${R.gameElo(acc[me], a.counts[me])} Elo`;
  $('elo-op').textContent = few ? '' : `≈ ${R.gameElo(acc[op], a.counts[op])} Elo`;
  $('cls-table').innerHTML = R.CLASS_ORDER
    .filter((c) => a.counts[me][c] || a.counts[op][c] || c !== 'forced')
    .map((c) => `<tr><td class="n">${a.counts[me][c] || 0}</td><td>${R.badgeSvg(c, 20)} ${R.CLASS_META[c].label}</td><td class="n">${a.counts[op][c] || 0}</td></tr>`)
    .join('');
}

function renderGraph(evals, cls, ply) {
  const n = evals.length - 1;
  const svg = $('graph');
  const W = 300;
  const H = 70;
  const x = (i) => (n ? (i / n) * W : 0);
  const y = (cp) => H - (R.winPct(cp) / 100) * H;
  const pts = evals.map((cp, i) => `${x(i).toFixed(1)},${y(cp).toFixed(1)}`).join(' ');
  const marks = cls.map((c, i) => (['mistake', 'blunder', 'miss', 'brilliant'].includes(c)
    ? `<rect x="${(x(i + 1) - 1).toFixed(1)}" y="0" width="2" height="${H}" fill="${R.CLASS_META[c].color}" opacity="0.85"/>` : '')).join('');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = `<rect width="${W}" height="${H}" fill="#3a3734"/>
    <polygon points="0,${H} ${pts} ${W},${H}" fill="#e8e6e3"/>
    <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="#888" stroke-width="0.5"/>
    ${marks}
    <rect x="${(x(ply) - 1.5).toFixed(1)}" y="0" width="3" height="${H}" fill="#7c5cff"/>`;
}
$('graph').onclick = (e) => {
  const g = shown();
  if (!g?.analysis) return;
  const r = $('graph').getBoundingClientRect();
  goPly(Math.round(((e.clientX - r.left) / r.width) * g.moves.length));
};

async function showHint() {
  const fen = current().fen();
  if (game.mode === 'puzzle') { // подсказка = ход из решения, задача считается нерешённой
    const u = game.solution[game.moves.length];
    hint = { fen, orig: u.slice(0, 2), dest: u.slice(2, 4) };
    puzzleFail();
    persist();
    return render();
  }
  const btn = $('btn-hint');
  btn.disabled = true;
  $('hint-label').textContent = 'Думаю…';
  try {
    const r = await engine.search(fen, { skill: 20, movetime: 1000 });
    if (r.uci && current().fen() === fen) {
      hint = { fen, orig: r.uci.slice(0, 2), dest: r.uci.slice(2, 4) };
      game.hints = (game.hints || 0) + 1;
      persist();
    }
  } catch (e) {
    showError('Подсказка не удалась: ' + e.message);
  }
  $('hint-label').textContent = 'Подсказка';
  render();
}
$('btn-hint').onclick = showHint;

// off = 1, если первый ход за чёрными (задачи); no = номер первого хода
function renderMoves(sans, cls, ply, off = 0, no = 1) {
  const ol = $('moves');
  ol.innerHTML = '';
  for (let k = 0; k < sans.length + off; k += 2) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="num">${no + k / 2}.</span>`;
    for (const j of [k - off, k + 1 - off]) {
      const s = document.createElement('span');
      if (j >= 0 && j < sans.length) {
        const c = cls?.[j];
        s.innerHTML = (c && !['good', 'excellent', 'forced'].includes(c) ? R.badgeSvg(c, 16) + ' ' : '') + sans[j];
        s.dataset.ply = j + 1;
        if (c && !GOOD.includes(c)) s.style.color = R.CLASS_META[c].color;
        if (j === ply - 1) s.classList.add('last');
      }
      li.appendChild(s);
    }
    ol.appendChild(li);
  }
}

function goPly(p) {
  const n = shown().moves.length;
  p = Math.max(0, Math.min(n, p));
  viewPly = p === n ? null : p;
  bestView = null;
  sandbox = null;
  render();
  updateEval();
}
$('key-moments').onclick = (e) => { const t = e.target.closest('[data-ply]'); if (t) goPly(+t.dataset.ply); };
$('moves').onclick = (e) => { const t = e.target.closest('[data-ply]'); if (t) goPly(+t.dataset.ply); };
$('nav-first').onclick = () => goPly(0);
$('nav-prev').onclick = () => goPly(shownPly() - 1);
$('nav-next').onclick = () => goPly(shownPly() + 1);
$('nav-last').onclick = () => goPly(Infinity);

// ---------- шкала оценки ----------
let barCp = null;
function renderEvalBar() {
  const bar = $('evalbar');
  const off = !settings.evalBar || shown()?.mode === 'puzzle';
  if (bar.hidden !== off) bar.hidden = off;
  bar.classList.toggle('flip', shown()?.player === 'b');
  if (barCp == null) return;
  const pct = 50 + 50 * (2 / (1 + Math.exp(-barCp / 400)) - 1);
  $('evalfill').style.height = pct + '%';
  $('evaltext').textContent = L.evalText(barCp);
}

async function evalWhite(fen) {
  if (evalCache.has(fen)) return evalCache.get(fen);
  const s = await engine.evaluate(fen, EVAL_MOVETIME);
  const v = L.toWhiteCp(s, fen.split(' ')[1]);
  evalCache.set(fen, v);
  return v;
}

async function updateEval() {
  if (!settings.evalBar || !shown() || shown().analysis || shown().mode === 'puzzle') return; // в разборе оценки уже посчитаны
  const fen = displayed().fen();
  try {
    const v = await evalWhite(fen);
    if (shown() && displayed().fen() === fen) { barCp = v; renderEvalBar(); }
  } catch { /* шкала не критична */ }
}

// ---------- ходы ----------
function sandboxShapes(chess) {
  const inf = sandbox.info;
  if (!inf || inf.fen !== chess.fen() || !inf.uci) return [];
  return [{ orig: inf.uci.slice(0, 2), dest: inf.uci.slice(2, 4), brush: 'green' }];
}

// Блестящий ход: соперник берёт отданную фигуру, дальше лучшая игра движка. Показываем, чем жертва окупается.
async function loadBrillLine(g, ply) {
  if (bestLine?.ply === ply) return;
  const c = L.replay(g.moves.slice(0, ply), g.fen);
  const move = c.history({ verbose: true }).at(-1);
  const sac = R.sacrificeOf(c, move);
  const sans = [move.san];
  let cp = null;
  try {
    if (sac) {
      c.move(sac.san);
      sans.push(sac.san);
      const turn = c.turn(); // оценка движка от стороны, сделавшей жертву
      const r = await engine.search(c.fen(), { skill: 20, movetime: 1200 });
      for (const u of (r.pvs[0]?.line || []).slice(0, 8)) {
        try { sans.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; }
      }
      cp = c.isCheckmate() ? (c.turn() === 'w' ? -10000 : 10000) : L.toWhiteCp(r.score, turn);
    }
  } catch (e) { return showError('Движок не ответил: ' + e.message); }
  if (bestView !== ply) return;
  bestLine = { ply, sans, step: sac ? 2 : 1, brill: true, sac, cp, actual: g.moves[ply] || null };
  render();
}

function brillText(bl) {
  if (!bl.sac) return '<div class="mc-why">Ход оценён как жертва, но точное взятие здесь не найти: смотри график оценки дальше по партии.</div>';
  const took = bl.actual === bl.sans[1];
  const end = bl.cp == null ? '' : Math.abs(bl.cp) >= 9000 ? ' Вариант заканчивается матом.' : ` Оценка в конце варианта за белых ${L.evalText(bl.cp)}.`;
  return `<div class="mc-why">Ход отдаёт ${R.sacrificeText(bl.sac)}: соперник может сыграть <b>${bl.sans[1]}</b>. Но после взятия у него всё плохо, вот лучшая игра обеих сторон.${end}</div>
    <div class="mc-why">В партии соперник ${bl.actual ? (took ? 'взял фигуру.' : `не стал брать и сыграл ${bl.actual}.`) : 'не успел ответить.'}</div>`;
}

// Вариант движка после лучшего хода: до 8 полуходов в SAN
async function loadBestLine(g, ply, best) {
  if (bestLine?.ply === ply) return;
  const c = L.replay(g.moves.slice(0, ply - 1), g.fen);
  c.move(best);
  try {
    const r = await engine.search(c.fen(), { skill: 20, movetime: 700 });
    const sans = [best];
    for (const u of (r.pvs[0]?.line || []).slice(0, 7)) {
      try { sans.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; }
    }
    if (bestView !== ply) return;
    bestLine = { ply, sans, step: 1 };
    render();
  } catch (e) { showError('Движок не ответил: ' + e.message); }
}

async function sandboxEval() {
  const c = sandboxChess(shown());
  const fen = c.fen();
  let info;
  if (c.isGameOver()) info = { fen, cp: c.isCheckmate() ? (c.turn() === 'w' ? -10000 : 10000) : 0, best: null };
  else {
    try {
      const r = await engine.search(fen, { skill: 20, movetime: 800 });
      const m = r.uci && new Chess(fen).move({ from: r.uci.slice(0, 2), to: r.uci.slice(2, 4), promotion: r.uci[4] });
      info = { fen, cp: L.toWhiteCp(r.score, c.turn()), best: m ? m.san : null, uci: r.uci };
    } catch (e) { return showError('Движок не ответил: ' + e.message); }
  }
  if (!sandbox || sandboxChess(shown()).fen() !== fen) return; // уже сходили дальше
  sandbox.info = info;
  render();
}

function onUserMove(orig, dest) {
  if (sandbox) {
    const c = sandboxChess(shown());
    const cands = c.moves({ verbose: true }).filter((m) => m.from === orig && m.to === dest);
    if (!cands.length) return render();
    const go = (m) => { sandbox.moves.push(m.san); render(); sandboxEval(); };
    if (cands[0].promotion) askPromotion(c.turn()).then((p) => (p ? go(cands.find((m) => m.promotion === p)) : render()));
    else go(cands[0]);
    return;
  }
  const chess = current();
  const cands = chess.moves({ verbose: true }).filter((m) => m.from === orig && m.to === dest);
  if (!cands.length) return render();
  const play = (m) => (game.mode === 'puzzle' ? puzzleMove(m) : applyMove(m.san));
  if (cands[0].promotion) {
    askPromotion(chess.turn()).then((p) => (p ? play(cands.find((m) => m.promotion === p)) : render()));
    return;
  }
  play(cands[0]);
}

// вспышка доски: мат или решённая задача
function flash(kind) {
  const b = $('board');
  b.classList.remove('fx-mate', 'fx-solved');
  void b.offsetWidth; // перезапуск анимации
  b.classList.add('fx-' + kind);
  setTimeout(() => b.classList.remove('fx-' + kind), 1400);
}

function applyMove(san) {
  if (game.clock) Clock.afterMove(game.clock, turnOf(game), Date.now());
  game.moves.push(san);
  token++;
  viewPly = null;
  const chess = current();
  if (game.mode === 'puzzle') puzzleCheckDone(chess);
  else game.result = L.gameResult(chess);
  persist();
  if (!review) {
    render();
    updateEval();
    if (settings.sound) moveFeedback(chess.history({ verbose: true }).at(-1));
    if (chess.isCheckmate()) flash('mate');
    else if (game.mode === 'puzzle' && game.result && !game.failed) flash('solved');
  }
  if (game.result && game.mode !== 'puzzle') finish();
  else if (!game.result) maybeAiTurn();
}

async function maybeAiTurn() {
  const chess = current();
  if (!game || game.result || busy) return;
  if (game.mode === 'local') { if (game.comment?.tip) { game.comment = null; render(); } coachTip(); liveAnalyze(); return; }
  if (chess.turn() === game.player) { coachTip(); liveAnalyze(); return; }
  const my = token;
  busy = true;
  hideError();
  render();
  try {
    const r = game.mode === 'puzzle' ? await puzzleReply(chess) : await engineMove(chess);
    if (my !== token) return;
    busy = false;
    if (r.comment !== undefined) game.comment = r.comment ? { text: r.comment, random: !!r.random } : null;
    applyMove(r.san);
    if (!game.result && cg.state.premovable.current) cg.playPremove(); // ход, сделанный заранее
  } catch (e) {
    if (my !== token) return;
    busy = false;
    showError(e.message || String(e), true);
    render();
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Разбор во время партии: пока игрок думает, движок свободен. Считаем позиции партии заранее (так же, как
// разбор после партии) и кладём в game.pos[i] с fen для проверки. Оценки нигде не показываются.
let liveRun = false;
async function liveAnalyze() {
  if (liveRun || !settings.liveAnalysis) return;
  liveRun = true;
  try {
    for (;;) {
      const g = game;
      if (!g || g.result || g.fen || g.mode === 'puzzle' || review || busy || (g.mode !== 'local' && turnOf(g) !== g.player)) break;
      const c = new Chess();
      const fens = [c.fen(), ...g.moves.map((m) => (c.move(m), c.fen()))];
      g.pos ??= [];
      let i = fens.length - 1; // сначала текущая позиция, потом пропущенные
      while (i >= 0 && g.pos[i]?.fen === fens[i]) i--;
      if (i < 0) break;
      const r = await engine.search(fens[i], { skill: 20, movetime: ANALYSIS_MOVETIME, multipv: 2 });
      if (game !== g) break;
      g.pos[i] = { fen: fens[i], score: r.pvs[0]?.score || r.score, uci: r.uci, second: r.pvs[1]?.score || null };
      persist();
    }
  } catch { /* разбор после партии досчитает сам */ }
  liveRun = false;
}

// Книга двойника пересобирается, только когда меняется история
let twinCache = null;
function twinBook() {
  const h = V.counted(load(K.history, []));
  const sig = h.length + ':' + (h[0]?.id ?? '');
  if (twinCache?.sig !== sig) twinCache = { sig, ...Twin.buildBook(h) };
  return twinCache;
}

async function engineMove(chess) {
  const mine = game.twin && Twin.bookMove(twinBook().book, chess.fen());
  if (mine) { await sleep(400); return { san: mine }; }
  const lines = [...(game.botOpenings || []).map((id) => openingOf(id)?.moves.split(' ') || []), ...(game.challenge?.moves ? [game.challenge.moves.split(' ')] : [])];
  const book = lines.length && Coach.botBookMove(game.moves, lines);
  if (book) { await sleep(400); return { san: book }; }
  const bot = game.botCfg || (game.bot ? BOTS[game.bot] : null);
  if (bot && Math.random() < bot.random) { await sleep(bot.movetime + 200); return { san: randomMove(chess) }; }
  const lv = bot || SF_LEVELS[game.level];
  const ch = bot?.style || (game.character && game.character !== 'normal' ? game.character : null);
  const r = await engine.search(chess.fen(), {
    skill: lv.skill ?? 20,
    elo: bot ? bot.uciElo || null : game.level === 'elo' ? game.elo : null,
    movetime: game.clock ? Math.min(lv.movetime, Math.max(50, game.clock[chess.turn()] / 40)) : lv.movetime, // в блице бот не сжигает время
    multipv: ch ? 4 : 1,
  });
  const uci = (ch && Ch.pickMove(ch, chess, r.pvs, game.ranked?.elo || (game.bot ? BOTS[game.bot].elo : 2000))) || r.uci;
  const m = uci && chess.moves({ verbose: true }).find((x) => x.from + x.to + (x.promotion || '') === uci);
  if (!m) throw new Error(`Stockfish вернул странный ход: ${r.uci}`);
  return { san: m.san };
}

// ---------- задачи ----------
const savePz = () => save(K.puzzles, pz);
const moveOf = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

function rate(score) {
  if (game.kind) return; // задача дня и свои ошибки рейтинг не меняют
  pz.rating = P.eloUpdate(pz.rating, game.rating, score);
  if (score) { pz.solved++; pz.streak++; } else { pz.failed++; pz.streak = 0; }
  savePz();
  cloud.savePuzzles(pz.rating, pz.solved).catch(() => {});
  markActive();
}

// Первая ошибка, подсказка или показ решения: задача не засчитана
function puzzleFail() {
  if (game.failed) return;
  game.failed = true;
  rate(0);
}

function puzzleCheckDone(chess) {
  if (game.moves.length < game.solution.length && !chess.isCheckmate()) return;
  game.result = { winner: game.player, reason: game.failed ? 'Решено, но не с первой попытки' : 'Решено!' };
  if (!game.failed) rate(1);
  if (game.kind) kindDone(game.kind === 'daily' || !game.failed); // в задаче дня ошибки считаются попытками
  if (game.brill) { // блестящий ход больше не повторяем, даже если решён со второй попытки
    const st = load(K_BP, { solved: [] });
    if (!st.solved.includes(game.brill)) { st.solved.push(game.brill); save(K_BP, st); }
  }
}

async function puzzleMove(m) {
  const n = game.moves.length;
  let ok = P.puzzleMoveOk(current().fen(), P.uciOf(m), game.solution[n], n === game.solution.length - 1);
  if (!ok && game.kind === 'mistake') { // в своих ошибках засчитываем и ход не хуже лучшего
    const g = game;
    const c = current();
    c.move(m.san);
    $('status').textContent = 'Проверяю ход…';
    try { const v = await evalWhite(c.fen()); ok = (g.player === 'w' ? 1 : -1) * (v - g.evalBest) >= -30; } catch { /* без движка только точный ход */ }
    if (game !== g) return;
    if (ok) game.solution[n] = P.uciOf(m);
  }
  if (!ok && game.brill && n > 0) { // продолжение атаки: засчитываем ход не хуже варианта движка
    const g = game;
    const mine = current();
    mine.move(m.san);
    const sol = current();
    sol.move(moveOf(g.solution[n]));
    $('status').textContent = 'Проверяю ход…';
    try {
      ok = mine.isCheckmate() || (g.player === 'w' ? 1 : -1) * ((await evalWhite(mine.fen())) - (await evalWhite(sol.fen()))) >= -30;
    } catch { /* без движка только точный ход */ }
    if (game !== g) return;
    if (ok) game.solution = [...game.solution.slice(0, n), P.uciOf(m)]; // свой путь: задача решена на этом ходе
  }
  if (!ok && game.kind === 'daily') game.tries = (game.tries || 1) + 1;
  if (ok) {
    hint = null;
    hideError();
    return applyMove(m.san);
  }
  puzzleFail();
  persist();
  showError('Неверно. Попробуй ещё раз или нажми «Решение».');
  render(); // фигура возвращается на место
}

async function puzzleReply(chess) {
  await new Promise((r) => setTimeout(r, game.moves.length ? 400 : 700));
  return { san: chess.move(moveOf(game.solution[game.moves.length])).san };
}

async function newPuzzle() {
  try {
    puzzles ??= await (await fetch('./puzzles.json')).json();
  } catch {
    return showError('Не удалось загрузить задачи. Проверь интернет и попробуй ещё.');
  }
  // примерно каждая четвёртая задача: блестящий ход из своих партий или партий друзей
  if (Math.random() < 0.25) {
    const pool = await brillPool();
    if (pool.length) {
      $('status').textContent = 'Готовлю задачу…';
      const b = await brillPuzzle(pool[Math.floor(Math.random() * pool.length)]);
      if (b) {
        game = b;
        token++; busy = false; viewPly = null; hint = null;
        hideError(); persist(); render();
        return;
      }
    }
  }
  const i = P.pickPuzzle(puzzles, pz.rating, new Set(pz.seen));
  const [fen, line, rating] = puzzles[i];
  if (!pz.seen.includes(i)) pz.seen.push(i);
  savePz();
  game = {
    id: Date.now(), date: new Date().toISOString(), mode: 'puzzle', idx: i, fen, rating,
    solution: line.split(' '),
    player: fen.split(' ')[1] === 'w' ? 'b' : 'w', // первый ход в базе делает соперник
    moves: [], comment: null, result: null, failed: false,
  };
  token++;
  busy = false;
  viewPly = null;
  hint = null;
  hideError();
  persist();
  render();
  maybeAiTurn();
}

$('btn-pz-next').onclick = () => { if (review) closeReview(); if (game?.kind === 'mistake') startMistake(); else newPuzzle(); };

// ---------- свои ошибки: позиции, где ты ошибся в разобранных партиях ----------
const K_MS = 'chess.mistakes';
function mistakeList() {
  const out = [];
  for (const h of load(K.history, [])) {
    const a = h.analysis;
    if (!a?.cls || !h.moves || !h.player) continue;
    a.cls.forEach((c, i) => {
      if ((i % 2 === 0 ? 'w' : 'b') === h.player && ['blunder', 'mistake', 'miss'].includes(c) && a.best[i]) out.push({ key: `${h.id}:${i}`, h, i });
    });
  }
  return out;
}
function startMistake() {
  const st = load(K_MS, { solved: [] });
  const all = mistakeList();
  if (!all.length) { showTab('home'); return alert('Пока нет разобранных партий с твоими ошибками. Сыграй и разбери несколько партий.'); }
  const left = all.filter((m) => !st.solved.includes(m.key));
  const pool = left.length ? left : all;
  const m = pool[Math.floor(Math.random() * pool.length)];
  const c = L.replay(m.h.moves.slice(0, m.i));
  const mv = new Chess(c.fen()).move(m.h.analysis.best[m.i]);
  boardTab = 'puzzle';
  showTab('puzzle', false);
  game = {
    id: Date.now(), date: new Date().toISOString(), mode: 'puzzle', kind: 'mistake', key: m.key, fen: c.fen(),
    solution: [mv.from + mv.to + (mv.promotion || '')], player: c.turn(), evalBest: m.h.analysis.evals[m.i],
    moves: [], result: null, failed: false,
    comment: { text: `${m.h.opponent}, ${new Date(m.h.date).toLocaleDateString('ru-RU')}. Здесь ты сыграл ${m.h.moves[m.i]} (${R.CLASS_META[m.h.analysis.cls[m.i]].label.toLowerCase()}). Найди ход сильнее. Осталось ошибок: ${left.length} из ${all.length}.` },
  };
  token++; busy = false; viewPly = null; hint = null;
  hideError(); persist(); render();
}

// ---------- блестящие ходы в общей базе задач: свои и друзей ----------
// Задача: найти жертву, соперник её берёт, дальше довести атаку по варианту движка
const K_BP = 'chess.brillpz';
let friendBrill = { at: 0, list: [] };
async function brillPool() {
  const all = myBrilliants().map((b) => ({ key: `me:${b.h.id}:${b.ply}`, h: b.h, ply: b.ply, who: 'Твоя партия' }));
  if (cloud.me && Date.now() - friendBrill.at > 5 * 60e3) { // друзей спрашиваем не чаще раза в 5 минут
    try {
      const list = [];
      for (const p of (await cloud.friends()).filter((x) => x.status === 'friend')) {
        for (const x of Array.isArray(p.app_data?.brill) ? p.app_data.brill : []) list.push({ key: `${p.id}:${x.id}:${x.p}`, uid: p.id, id: x.id, ply: +x.p, who: `Партия ${p.username}` });
      }
      friendBrill = { at: Date.now(), list };
    } catch { /* без сети только свои */ }
  }
  const solved = new Set(load(K_BP, { solved: [] }).solved);
  return [...all, ...friendBrill.list].filter((m) => !solved.has(m.key));
}

// Готовая задача из блестящего хода или null
async function brillPuzzle(m) {
  let h = m.h;
  try { h ??= await cloud.gameOf(m.uid, m.id); } catch { return null; }
  if (!h?.moves?.[m.ply - 1]) return null;
  const start = L.replay(h.moves.slice(0, m.ply - 1));
  const t = new Chess(start.fen());
  const mv = t.move(h.moves[m.ply - 1]);
  const solution = [P.uciOf(mv)];
  const sac = R.sacrificeOf(t, mv);
  if (sac) {
    solution.push(P.uciOf(t.move(sac.san)));
    try {
      const r = await engine.search(t.fen(), { skill: 20, movetime: 1000 });
      for (const u of (r.pvs[0]?.line || []).slice(0, 3)) { try { t.move(moveOf(u)); solution.push(u); } catch { break; } }
    } catch { /* без продолжения: только сама жертва */ }
    if (solution.length % 2 === 0) solution.pop(); // задача заканчивается ходом игрока
  }
  // shortcut: сложность по длине решения (1, 2, 3 хода игрока), точного рейтинга у таких задач нет
  const rating = [1400, 1700, 1900][Math.min(2, (solution.length - 1) / 2)];
  return {
    id: Date.now(), date: new Date().toISOString(), mode: 'puzzle', brill: m.key, fen: start.fen(), rating,
    solution, player: start.turn(), moves: [], result: null, failed: false,
    comment: { text: `Блестящий ход: ${m.who.toLowerCase()}, ${new Date(h.date).toLocaleDateString('ru-RU')}. Найди жертву${solution.length > 1 ? ' и доведи атаку' : ''}.` },
  };
}

// ---------- задача дня: одна на всех, результаты друзей ----------
const K_DAILY = 'chess.daily';
const dayUTC = () => new Date().toISOString().slice(0, 10);
async function startDaily() {
  try { puzzles ??= await (await fetch('./puzzles.json')).json(); } catch { return alert('Не удалось загрузить задачи. Проверь интернет.'); }
  const day = dayUTC();
  const i = P.dailyIndex(day, puzzles.length);
  const [fen, line, rating] = puzzles[i];
  boardTab = 'puzzle';
  showTab('puzzle', false);
  game = {
    id: Date.now(), date: new Date().toISOString(), mode: 'puzzle', kind: 'daily', day, idx: i, fen, rating,
    solution: line.split(' '), player: fen.split(' ')[1] === 'w' ? 'b' : 'w', started: Date.now(), tries: 1,
    moves: [], comment: null, result: null, failed: false,
  };
  token++; busy = false; viewPly = null; hint = null;
  hideError(); persist(); render(); renderDaily(); maybeAiTurn();
}
function kindDone(solved) {
  if (game.kind === 'mistake') {
    const st = load(K_MS, { solved: [] });
    if (solved && !st.solved.includes(game.key)) { st.solved.push(game.key); save(K_MS, st); }
    return;
  }
  const d = load(K_DAILY, {});
  if (d.day === game.day) return renderDaily(); // засчитывается только первая попытка дня
  const secs = Math.round((Date.now() - game.started) / 1000);
  save(K_DAILY, { day: game.day, solved, tries: game.tries || 1, secs });
  markActive();
  if (cloud.me) cloud.saveDaily(game.day, solved, game.tries || 1, secs).then(renderDaily, renderDaily);
  else renderDaily();
}
async function renderDaily() {
  const el = $('daily-board');
  el.hidden = game?.kind !== 'daily';
  if (el.hidden) return;
  const mine = load(K_DAILY, {});
  const done = mine.day === game.day;
  const fmt = (r) => r.solved ? `решил${r.tries > 1 ? `, попыток ${r.tries}` : ' с первой'} · ${Math.floor(r.secs / 60)}:${String(r.secs % 60).padStart(2, '0')}` : 'не решил';
  el.innerHTML = `<b>Задача дня ${game.day.split('-').reverse().join('.')}</b><p class="muted small-text">${done ? 'Ты: ' + fmt(mine) : 'Реши, чтобы попасть в таблицу. Засчитывается первая попытка.'}</p><div id="daily-rows" class="small-text muted">${cloud.me ? 'Загружаю друзей…' : 'Войди в аккаунт, чтобы видеть результаты друзей.'}</div>`;
  if (!cloud.me) return;
  try {
    const [rows, fr] = await Promise.all([cloud.dailyResults(game.day), cloud.friends()]);
    const name = new Map(fr.map((p) => [p.id, p.username]));
    name.set(cloud.me.id, cloud.me.username + ' (ты)');
    rows.sort((a, b) => (b.solved - a.solved) || (a.tries - b.tries) || (a.secs - b.secs));
    $('daily-rows').innerHTML = rows.length
      ? rows.map((r, k) => `<div class="daily-row"><span>${k + 1}. ${esc(name.get(r.user_id) || 'игрок')}</span><span>${fmt(r)}</span></div>`).join('')
      : 'Сегодня ещё никто из друзей не решал.';
  } catch (e) {
    $('daily-rows').textContent = 'Таблица недоступна: ' + e.message;
  }
}
$('btn-pz-solution').onclick = () => {
  if (game?.mode !== 'puzzle' || game.result) return;
  token++;
  busy = false;
  viewPly = null;
  hint = null;
  puzzleFail();
  const c = current();
  for (const u of game.solution.slice(game.moves.length)) game.moves.push(c.move(moveOf(u)).san);
  game.result = { winner: null, reason: 'Решение показано' };
  if (game.kind) kindDone(false);
  hideError();
  persist();
  render();
};

// ---------- тренировка дебюта: теория, потом советы движка до конца партии ----------
async function coachTip() {
  if (!game || game.result) return;
  const chess = current();
  const side = chess.turn();
  const o = openingOf(game.mode === 'local' ? game.local?.[side] : game.training);
  if (!o) return;
  const fen = chess.fen();
  const my = token;
  const st = Coach.bookState(game.moves, o.moves.split(' '), side);
  let san;
  let text;
  if (st.inBook) {
    san = st.next;
    text = `По дебюту: ${san}. ${o.notes[game.moves.length + 1] || ''}`;
  } else {
    let r;
    try { r = await engine.search(fen, { skill: 20, movetime: 700 }); } catch { return; }
    if (my !== token || current().fen() !== fen) return;
    const m = chess.moves({ verbose: true }).find((x) => x.from + x.to + (x.promotion || '') === r.uci);
    if (!m) return;
    san = m.san;
    const d = st.deviation;
    const head = d
      ? d.mine ? `Ты отошёл от теории: сыграл ${d.played}, по дебюту было ${d.expected}. ` : `Соперник свернул с теории (${d.played} вместо ${d.expected}). `
      : 'Дебют разыгран. ';
    text = (game.coachMsg?.[side] ? '' : head) + `Совет: ${san}. ${Coach.explainMove(m, game.moves.length)}`;
    game.coachMsg = { ...game.coachMsg, [side]: true };
  }
  const mv = chess.move(san);
  hint = { fen, orig: mv.from, dest: mv.to };
  game.comment = { text, tip: true };
  persist();
  render();
}

// ---------- челлендж: колесо дебютов и N партий подряд одним дебютом ----------
let wheel = null;
let openingsDb = null; // база Lichess, грузится при первом открытии челленджа
const chOpening = (ch) => ch && (ch.opening || openingOf(ch.op)); // ранние челленджи хранили только id своего дебюта
function challengeLine() {
  const ch = load(K.challenge, null);
  if (!ch || ch.finished) return `колесо из ${openingsDb ? openingsDb.length : 'тысяч'} дебютов, 5–15 партий`;
  return `${chOpening(ch)?.name || ''} · ${Cg.doneCount(ch)} из ${ch.total}`;
}
async function showChallenge() {
  showTab('challenge');
  const el = $('scr-challenge');
  const ch = load(K.challenge, null);
  const op = chOpening(ch);
  if ((!op || ch.finished) && !openingsDb) {
    el.innerHTML = '<p class="muted">Загружаю базу дебютов…</p>';
    try { openingsDb = Cg.fromDb(await (await fetch('./openings-db.json')).json()); } catch { el.innerHTML = '<p class="warn">Не удалось загрузить базу дебютов. Проверь интернет.</p>'; return; }
  }
  const head = '<button class="link" id="ch-back">‹ Главная</button><h1>Челлендж</h1>';
  if (!op || ch.finished) {
    wheel = Cg.wheelOf(openingsDb);
    el.innerHTML = head + `<p class="muted small-text">База Lichess: ${openingsDb.length} дебютов. Крути колесо. Выпавший дебют нужно сыграть от ${Cg.MIN_GAMES} до ${Cg.MAX_GAMES} партий подряд, цвет задаёт дебют. Партия засчитывается, если ты сыграл свои первые ${Cg.NEED_OWN} хода по теории и партия не короче ${Cg.MIN_PLIES / 2} ходов (кроме мата).</p>
      ${ch?.finished ? `<p class="small-text">Прошлый челлендж «${esc(op?.name || '')}» пройден: ${Cg.doneCount(ch)} из ${ch.total}.</p>` : ''}
      <div class="wheel"><div class="wheel-arrow"></div><div id="ch-wheel">${Cg.wheelSvg(wheel)}</div></div>
      <button id="ch-spin" class="primary" style="width:100%">Крутить</button>`;
    $('ch-spin').onclick = spinWheel;
  } else {
    const rows = ch.games.map((g, i) => `<div class="small-text">${i + 1}. <b class="res-${g.outcome}">${{ win: 'Победа', loss: 'Поражение', draw: 'Ничья' }[g.outcome]}</b> · ${g.counted ? 'засчитана' : `<span class="muted">не засчитана: ${esc(g.why)}</span>`}</div>`).join('');
    el.innerHTML = head + `<div class="card"><b>${esc(op.name)}</b> · ${op.side === 'w' ? 'белыми' : 'чёрными'}
      <p class="muted small-text">${op.about ? esc(op.about) : `ECO ${esc(op.eco || '')}`}</p>
      <p class="small-text">Теория: ${esc(op.moves)}</p>
      <div class="wl"><i style="width:${(Cg.doneCount(ch) / ch.total) * 100}%;background:var(--accent)"></i></div>
      <p class="small-text">Засчитано ${Cg.doneCount(ch)} из ${ch.total}</p>${rows}</div>
      ${ch.learned ? '' : '<p class="small-text">Сначала выучи дебют: пройди тренировку без ошибок. Тренировку можно повторять сколько угодно.</p>'}
      <button id="ch-learn" class="${ch.learned ? 'small' : 'primary'}" style="width:100%;margin-bottom:8px">${ch.learned ? 'Повторить дебют' : 'Учить дебют'}</button>
      <button id="ch-play" class="primary" style="width:100%"${ch.learned ? '' : ' disabled'}>Играть партию ${Cg.doneCount(ch) + 1} из ${ch.total}</button>
      <button id="ch-drop" class="small" style="width:100%;margin-top:8px">Бросить челлендж</button>`;
    $('ch-play').onclick = () => startChallengeGame(op);
    $('ch-learn').onclick = () => learnOpening(op, {
      back: showChallenge,
      onPass: () => { const c = load(K.challenge, null); if (c && c.op === ch.op) { c.learned = true; save(K.challenge, c); } },
    });
    $('ch-drop').onclick = () => { if (confirm('Бросить челлендж? Прогресс по нему пропадёт.')) { save(K.challenge, null); showChallenge(); } };
  }
  $('ch-back').onclick = () => showTab('home');
}
function spinWheel() {
  const ch = Cg.spin(wheel);
  $('ch-spin').disabled = true;
  const svg = $('ch-wheel');
  svg.style.transition = 'transform 3.5s cubic-bezier(.17,.67,.2,1)';
  svg.style.transform = `rotate(${Cg.landAngle(ch.idx, wheel.length)}deg)`;
  const done = () => {
    save(K.challenge, ch);
    const op = ch.opening;
    alert(`Выпало: ${op.name} (${op.side === 'w' ? 'белыми' : 'чёрными'}). Сначала выучи его, потом сыграй им ${ch.total} партий.`);
    showChallenge();
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) done(); else setTimeout(done, 3700);
}
// Партия челленджа: цвет по дебюту, бот на твоём уровне («Ровня») идёт по линии дебюта, пока ты в теории
function startChallengeGame(op) {
  if (game && !game.result && game.moves.length && !confirm('Текущая партия не закончена. Начать партию челленджа?')) return;
  cg.cancelPremove();
  const elo = equal.rating;
  boardTab = 'game';
  showTab('game', false);
  game = {
    id: Date.now(), date: new Date().toISOString(), mode: 'stockfish', ranked: null, character: null, twin: null,
    botCfg: Rk.botFor(elo), elo: null, bot: null, training: null, botOpenings: [], local: null, clock: null,
    challenge: { op: op.id, elo, moves: op.moves }, player: op.side, moves: [], comment: null, result: null,
  };
  token++; busy = false; viewPly = null; barCp = 0;
  hideError(); persist(); render(); updateEval(); maybeAiTurn();
}

// ---------- партия ----------
function newGame() {
  cg.cancelPremove();
  const isEqual = settings.mode === 'equal';
  const isRanked = settings.mode === 'ranked' || isEqual;
  const isTwin = settings.mode === 'twin';
  const twinLv = isTwin ? Twin.twinElo(V.counted(load(K.history, [])), ranked.rating) : null;
  const oppElo = isEqual ? equal.rating : isRanked ? Rk.nextOpponent(ranked) : null;
  const trainOp = settings.mode === 'stockfish' && settings.kind === 'train' ? openingOf(settings.train) : null;
  const player = settings.mode === 'local' ? 'w' : isRanked ? (Math.random() < 0.5 ? 'w' : 'b') : trainOp ? trainOp.side : settings.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : settings.color;
  game = {
    id: Date.now(),
    date: new Date().toISOString(),
    mode: isRanked || isTwin ? 'stockfish' : settings.mode,
    ranked: isEqual ? { elo: oppElo, name: 'Ровня', placement: false, equal: true } : isRanked ? { elo: oppElo, name: Rk.randomName(), placement: ranked.rating == null } : null,
    character: isEqual ? null : isRanked ? Object.keys(Ch.CHARACTERS)[Math.floor(Math.random() * 4)] : settings.mode === 'stockfish' ? settings.character : null,
    twin: isTwin ? { elo: twinLv.elo, name: `${cloud.me?.username || 'Ты'} · двойник` } : null,
    botCfg: isRanked ? Rk.botFor(oppElo) : isTwin ? Rk.botFor(twinLv.elo) : null,
    elo: null,
    bot: settings.mode === 'stockfish' ? settings.bot : null,
    training: settings.mode === 'stockfish' && settings.kind === 'train' ? settings.train : null,
    botOpenings: settings.mode === 'stockfish' ? settings.botOpenings.slice() : [],
    local: settings.mode === 'local' ? { w: settings.localW || null, b: settings.localB || null } : null,
    clock: ['stockfish', 'local', 'ranked', 'twin', 'equal'].includes(settings.mode) ? Clock.makeClock(settings.time) : null,
    player,
    moves: [],
    comment: null,
    result: null,
  };
  token++;
  busy = false;
  viewPly = null;
  barCp = 0;
  hideError();
  persist();
  render();
  updateEval();
  maybeAiTurn();
}

function undo() {
  if (!game || game.result || game.clock || game.ranked) return;
  const nm = undoneMoves(game);
  if (nm.length === game.moves.length) return;
  game.moves = nm;
  game.comment = null;
  cg.cancelPremove();
  token++;
  busy = false;
  viewPly = null;
  hideError();
  persist();
  render();
  updateEval();
  coachTip();
}

function resign() {
  if (!game || game.result || !confirm('Сдаться?')) return;
  token++;
  busy = false;
  viewPly = null;
  const loser = game.mode === 'local' ? turnOf(game) : game.player;
  game.result = { winner: loser === 'w' ? 'b' : 'w', reason: game.mode === 'local' ? (loser === 'w' ? 'Белые сдались' : 'Чёрные сдались') : 'Вы сдались' };
  persist();
  render();
  finish();
}

const outcome = (g) => (g.result.winner == null ? 'draw' : g.result.winner === g.player ? 'win' : 'loss');
const resultTitle = (g) => (g.mode === 'local'
  ? (g.result.winner ? `Победа ${g.result.winner === 'w' ? 'белых' : 'чёрных'}` : 'Ничья')
  : ({ win: 'Победа', loss: 'Поражение', draw: 'Ничья' })[outcome(g)]);
const pgnOf = (g) => {
  if (g.mode === 'local') return L.buildPgn(g, 'Белые', 'Чёрные');
  const me = 'Я';
  const opp = opponentLabel(g);
  return L.buildPgn(g, g.player === 'w' ? me : opp, g.player === 'w' ? opp : me);
};

// День засчитан в серию; прогресс уходит в аккаунт
function markActive() {
  streak = Aw.markDay(streak);
  save(K.streak, streak);
  pushSync();
}
const awardsNow = () => Aw.earned(Aw.awardStats(V.counted(load(K.history, [])), ranked.peak, streak));

function finish() {
  if (!game.recorded) {
    const awBefore = awardsNow();
    const hist = load(K.history, []);
    const entry = {
      id: game.id, date: game.date, mode: game.mode, opponent: opponentLabel(game),
      group: game.challenge ? 'Челлендж' : game.ranked?.equal ? 'Ровня' : game.ranked ? 'Рейтинговая' : game.twin ? 'Двойник' : game.mode === 'local' ? 'Вдвоём' 
        : game.bot ? `${BOTS[game.bot].name} ${BOTS[game.bot].elo}` : (game.level === 'elo' ? 'По Elo' : SF_LEVELS[game.level].label),
      training: game.training || null,
      outcome: outcome(game), reason: game.result.reason, pgn: pgnOf(game),
      player: game.player, moves: game.moves.slice(), analysis: game.analysis || null,
    };
    hist.unshift(entry);
    if (game.ranked?.equal) {
      const before = equal.rating;
      equal = Rk.applyEqual(equal, { win: 1, draw: 0.5, loss: 0 }[outcome(game)]);
      save(K.equal, equal);
      pushSync();
      game.rankedResult = { equal: true, before, after: equal.rating };
      entry.elo = equal.rating - before; // для отката, если партию не засчитают
    } else if (game.ranked) {
      ranked = Rk.applyResult(ranked, game.ranked.elo, { win: 1, draw: 0.5, loss: 0 }[outcome(game)]);
      save(K.ranked, ranked);
      cloud.saveRanked(ranked.rating).catch(() => {});
      pushSync();
      game.rankedResult = { ...ranked.log[0], placed: ranked.placed, rating: ranked.rating };
      entry.elo = ranked.log[0].after - ranked.log[0].before;
    }
    if (game.challenge) {
      const ch = load(K.challenge, null);
      const op = chOpening(ch);
      if (ch && op && ch.op === game.challenge.op && !ch.games.some((x) => x.id === game.id)) {
        const j = Cg.judge(game, op.moves.split(' '), op.side);
        ch.games.push({ id: game.id, outcome: entry.outcome, counted: j.counted, why: j.why });
        if (Cg.isComplete(ch)) ch.finished = new Date().toISOString();
        save(K.challenge, ch);
        game.rankedResult = { challenge: true, text: j.counted
          ? `Челлендж «${op.name}»: партия засчитана, ${Cg.doneCount(ch)} из ${ch.total}.${ch.finished ? ' Челлендж пройден!' : ''}`
          : `Челлендж «${op.name}»: партия не засчитана, ${j.why}. Засчитано ${Cg.doneCount(ch)} из ${ch.total}.` };
      }
      entry.challenge = game.challenge.op;
    }
    game.newAch = A.countsForAchievements(entry) ? A.openingsIn(entry.moves, entry.player).filter((id) => !achStore[id]) : [];
    save(K.history, hist.slice(0, 300));
    syncAch(hist);
    syncHistory();
    markActive();
    game.newAwards = [...awardsNow()].filter((id) => !awBefore.has(id));
    game.recorded = true;
    persist();
  }
  showResult();
  autoAnalyze(game);
}

// Разбор каждой партии сразу после конца: позиции почти все посчитаны во время игры (game.pos),
// так что обычно это доли секунды. Результат идёт в историю: точность, ошибки, блестящие ходы.
let autoJob = null; // {g, done: Promise}
function autoAnalyze(g) {
  if (g.analysis || g.fen || g.mode === 'puzzle' || g.moves.length < 2 || autoJob?.g === g) return;
  const st = $('analysis-status');
  const show = (t) => { if (game === g && $('dlg-result').open) st.textContent = t; };
  const done = (async () => {
    try {
      const positions = await enginePositions(g.moves, (i) => show(`Разбираю партию: ${i} из ${g.moves.length}`), () => true, g.pos);
      if (g.analysis) return;
      g.analysis = R.buildReview(g.moves, positions);
      if (game === g) persist();
      const hist = load(K.history, []);
      const h = hist.find((x) => x.id === g.id);
      if (h) { h.analysis = g.analysis; h.synced = false; save(K.history, hist); syncHistory(); pushSync(); }
      const brill = R.brilliantsOf({ moves: g.moves, player: g.player, analysis: g.analysis }).length;
      show(accText(g) + (brill ? ` · блестящих ходов: ${brill}!` : ''));
      if (game === g) $('btn-analyze').textContent = 'Открыть разбор';
    } catch (e) { show('Разбор не удался: ' + e.message); }
  })();
  autoJob = { g, done };
}

function showResult() {
  $('result-title').textContent = resultTitle(game);
  $('result-reason').textContent = `${game.result.reason} · ${opponentLabel(game)} · ходов: ${Math.ceil(game.moves.length / 2)}${game.hints ? ` · подсказок: ${game.hints}` : ''}`;
  $('analysis-status').textContent = game.analysis ? accText(game) : '';
  $('btn-analyze').textContent = game.analysis ? 'Открыть разбор' : 'Разбор партии';
  $('btn-analyze').hidden = game.moves.length === 0;
  $('btn-analyze').disabled = false;
  const names = [...(game.newAwards || []).map((id) => Aw.AWARDS.find((a) => a.id === id)?.name),
    ...(game.newAch || []).map((id) => A.ACHIEVEMENTS.find((a) => a.id === id)?.name)].filter(Boolean);
  $('result-ach').hidden = !names.length;
  $('result-ach').textContent = (names.length > 1 ? 'Новые достижения: ' : 'Новое достижение: ') + names.join(', ');
  // челлендж: следующая партия одной кнопкой
  const ch = game.challenge && load(K.challenge, null);
  const inCh = !!ch && ch.op === game.challenge.op;
  $('btn-result-challenge').hidden = !inCh;
  $('btn-result-new').classList.toggle('primary', !inCh);
  if (inCh) $('btn-result-challenge').textContent = ch.finished ? 'К челленджу' : `Продолжить челлендж: партия ${Cg.doneCount(ch) + 1} из ${ch.total}`;
  const rr = game.rankedResult;
  $('result-rank').hidden = !rr;
  if (rr) $('result-rank').textContent = rankResultText(rr);
  $('dlg-result').showModal();
}

const accText = (g) => { const a = R.gameAccuracy(g.analysis.evals); return 'Точность: вы ' + (a[g.player] ?? '–') + '%, соперник ' + (a[g.player === 'w' ? 'b' : 'w'] ?? '–') + '%'; };

// g: текущая партия или партия из истории; out: куда писать прогресс
// Оценки движка для каждой позиции партии; null, если alive() сказал прекратить
async function enginePositions(moves, onStep, alive, cache = []) {
  const c = new Chess();
  const positions = [];
  for (let i = 0; i <= moves.length; i++) {
    if (i > 0) c.move(moves[i - 1]);
    onStep(i);
    if (cache[i]?.fen === c.fen()) { positions.push(cache[i]); continue; } // посчитано во время партии
    const r = await engine.search(c.fen(), { skill: 20, movetime: ANALYSIS_MOVETIME, multipv: 2 });
    positions.push({ score: r.pvs[0]?.score || r.score, uci: r.uci, second: r.pvs[1]?.score || null });
    if (!alive()) return null;
  }
  return positions;
}

async function analyze(g, btn, out) {
  if (autoJob?.g === g && !g.analysis) { btn.disabled = true; await autoJob.done; btn.disabled = false; } // уже разбирается
  if (g.analysis) return openAnalysis();
  btn.disabled = true;
  try {
    const positions = await enginePositions(g.moves, (i) => { out.textContent = 'Stockfish разбирает партию: ' + i + ' из ' + g.moves.length; }, () => shown() === g || game === g, g.pos);
    if (!positions) return;
    g.analysis = R.buildReview(g.moves, positions);
    if (g === game) persist();
    const hist = load(K.history, []);
    const h = hist.find((x) => x.id === g.id);
    if (h) { h.analysis = g.analysis; h.synced = false; save(K.history, hist); syncHistory(); }
    out.textContent = accText(g);
    btn.disabled = false;
    btn.textContent = 'Открыть разбор';
    openAnalysis();
  } catch (e) {
    out.textContent = 'Разбор не удался: ' + e.message;
    btn.disabled = false;
  }
}

function openAnalysis() {
  $('dlg-result').close();
  goPly(1);
  $('review-top').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// ---------- разбор всех партий и блестящие ходы ----------
// Блестящие ходы по всем разобранным партиям, новые сверху
const myBrilliants = () => load(K.history, []).flatMap((h) => R.brilliantsOf(h).map((b) => ({ h, ...b })));
let bulk = null; // идёт разбор всех: {done, total, ply, n, stop}
async function analyzeAll(onTick) {
  if (bulk) { bulk.stop = true; return; }
  const ids = load(K.history, []).filter((h) => !h.analysis && h.moves?.length && h.player).map((h) => h.id);
  bulk = { done: 0, total: ids.length, ply: 0, n: 0, stop: false };
  onTick();
  for (const id of ids) {
    const h0 = load(K.history, []).find((x) => x.id === id);
    if (h0 && !h0.analysis) {
      let positions;
      try {
        positions = await enginePositions(h0.moves, (i) => { bulk.ply = i; bulk.n = h0.moves.length; onTick(); }, () => !bulk.stop);
      } catch (e) { console.warn('Разбор всех:', e.message); break; }
      if (!positions) break;
      const hist = load(K.history, []);
      const h = hist.find((x) => x.id === id);
      if (h) { h.analysis = R.buildReview(h.moves, positions); h.synced = false; save(K.history, hist); }
    }
    bulk.done++;
    onTick();
  }
  bulk = null;
  syncHistory();
  pushSync();
  onTick();
}

// ---------- просмотр партии из истории ----------
function openReview(h, meName = null, ply = null) {
  let { moves, player } = h;
  if (!moves) { // записи до этой версии хранили только PGN
    const c = new Chess();
    c.loadPgn(h.pgn);
    moves = c.history();
    player = /\[White "Я"\]/.test(h.pgn) ? 'w' : 'b';
  }
  const other = player === 'w' ? 'b' : 'w';
  const winner = h.outcome === 'draw' ? null : h.outcome === 'win' ? player : other;
  const date = new Date(h.date).toLocaleDateString('ru-RU');
  review = { id: h.id, pgn: h.pgn, date: h.date, moves, player, analysis: R.upgradeAnalysis(moves, h.analysis) || null, result: { winner, reason: h.reason }, title: `${date}, ${h.opponent}`, opp: h.opponent, sub: [date, h.opening].filter(Boolean).join(' · '), me: meName };
  showTab(boardTab, false);
  viewPly = null;
  $('dlg-history').close();
  render();
  updateEval();
  if (ply) goPly(ply);
}

function closeReview() {
  review = null;
  viewPly = null;
  render();
  updateEval();
}

// ---------- ошибки ----------
function showError(msg, retry) {
  $('error-text').textContent = msg;
  $('btn-retry').hidden = !retry;
  $('error').hidden = false;
}
function hideError() { $('error').hidden = true; }

// ---------- превращение ----------
function askPromotion(color) {
  const dlg = $('dlg-promo');
  return new Promise((resolve) => {
    const box = $('promo-pieces');
    box.innerHTML = '';
    for (const [p, role] of [['q', 'queen'], ['r', 'rook'], ['b', 'bishop'], ['n', 'knight']]) {
      const b = document.createElement('button');
      b.innerHTML = `<span class="cg-wrap"><piece class="${role} ${L.colorName(color)}"></piece></span>`;
      b.onclick = () => { dlg.close(); resolve(p); };
      box.appendChild(b);
    }
    $('btn-promo-cancel').onclick = () => { dlg.close(); resolve(null); };
    dlg.oncancel = () => resolve(null);
    dlg.showModal();
  });
}

// ---------- копирование ----------
async function copyText(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
    const old = btn.textContent;
    btn.textContent = 'Скопировано';
    setTimeout(() => { btn.textContent = old; }, 1500);
  } catch {
    prompt('Скопируй PGN:', text);
  }
}

// ---------- настройки ----------
function fillSelect(sel, obj, value) {
  sel.innerHTML = Object.entries(obj).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  sel.value = value;
}

function renderSettings() {
  $('set-evalbar').checked = settings.evalBar;
  $('set-sound').checked = settings.sound;
  $('set-premoves').checked = settings.premoves;
  $('set-live').checked = settings.liveAnalysis !== false;
  fillSelect($('set-theme'), BOARD_THEMES, settings.theme.preset);
  fillSelect($('set-pieces'), PIECE_SETS, settings.pieces);
  $('set-custom').hidden = settings.theme.preset !== 'custom';
  $('set-light').value = settings.theme.light;
  $('set-dark').value = settings.theme.dark;
}

$('btn-settings').onclick = () => { renderSettings(); $('dlg-settings').showModal(); };
$('set-sound').onchange = (e) => { settings.sound = e.target.checked; saveSettings(); };
$('set-evalbar').onchange = (e) => { settings.evalBar = e.target.checked; saveSettings(); render(); updateEval(); };
$('btn-settings-close').onclick = () => $('dlg-settings').close();
$('set-live').onchange = (e) => { settings.liveAnalysis = e.target.checked; saveSettings(); if (settings.liveAnalysis) liveAnalyze(); };
$('set-premoves').onchange = (e) => {
  settings.premoves = e.target.checked;
  saveSettings();
  cg.set({ premovable: { enabled: settings.premoves } });
  if (!settings.premoves) cg.cancelPremove();
};
$('set-theme').onchange = (e) => {
  const v = e.target.value;
  const p = BOARD_THEMES[settings.theme.preset];
  // «Свои цвета» начинаются с текущей темы
  settings.theme = v === 'custom' && p?.light ? { preset: v, light: p.light, dark: p.dark } : { ...settings.theme, preset: v };
  saveSettings();
  applyTheme();
  renderSettings();
};
$('set-pieces').onchange = (e) => { settings.pieces = e.target.value; saveSettings(); applyPieces(); };
for (const k of ['light', 'dark']) {
  $('set-' + k).oninput = (e) => { settings.theme[k] = e.target.value; applyTheme(); };
  $('set-' + k).onchange = () => saveSettings();
}

// ---------- новая партия ----------
function renderNewGame() {
  for (const b of $('new-mode').children) b.classList.toggle('on', b.dataset.v === settings.mode);
  for (const b of $('new-color').children) b.classList.toggle('on', b.dataset.v === settings.color);
  $('new-color').hidden = ['puzzle', 'local', 'ranked', 'equal'].includes(settings.mode);
  $('new-ranked').hidden = !['ranked', 'equal'].includes(settings.mode);
  $('new-twin').hidden = settings.mode !== 'twin';
  if (settings.mode === 'twin') {
    const tb = twinBook();
    const lv = Twin.twinElo(V.counted(load(K.history, [])), ranked.rating);
    $('new-twin').textContent = (tb.games
      ? `Двойник изучил ${tb.games} твоих партий (${tb.positions} позиций): играет твоими ходами, пока партия идёт по знакомым позициям.`
      : 'Пока нет твоих партий: двойник будет играть только движком. Сыграй партии или импортируй их с chess.com.')
      + ` Дальше играет движок на твоём уровне: ≈ ${lv.elo} Elo (${lv.from}).`;
  }
  $('new-ranked').textContent = settings.mode === 'equal'
    ? `Твой рейтинг в «Ровне» ${equal.rating}. Бот играет ровно на ${equal.rating}: выиграл, и он станет сильнее, проиграл, слабее. Цвет случайный, без подсказок и отмены ходов.`
    : ranked.rating == null
    ? `Калибровка: сыграно ${ranked.placed} из ${Rk.PLACEMENT}. Первые ${Rk.PLACEMENT} партий определяют твой рейтинг, соперник подбирается по результатам. Цвет случайный, без подсказок и отмены ходов.`
    : `Твой рейтинг ${ranked.rating}, ${Rk.divisionOf(ranked.rating).label}. Соперник примерно твоего уровня. Характер бота и цвет случайные, без подсказок и отмены ходов. Если бросить партию, засчитается поражение.`;
  $('new-local').hidden = settings.mode !== 'local';
  $('new-time-wrap').hidden = !['stockfish', 'local', 'ranked', 'twin', 'equal'].includes(settings.mode);
  $('new-pz').hidden = settings.mode !== 'puzzle';
  $('new-pz').textContent = `Задачи из базы Lichess, без ИИ. Ваш рейтинг: ${pz.rating}, решено ${pz.solved} из ${pz.solved + pz.failed}.`;
  $('new-sf').hidden = settings.mode !== 'stockfish';
  const train = settings.mode === 'stockfish' && settings.kind === 'train';
  for (const b of $('new-kind').children) b.classList.toggle('on', b.dataset.v === settings.kind);
  $('new-train-wrap').hidden = !train;
  $('new-train-hint').hidden = !train;
  if (train) $('new-color').hidden = true; // цвет задаёт дебют
  const o = openingOf(settings.train);
  $('new-train-hint').textContent = o ? `Играешь ${o.side === 'w' ? 'белыми' : 'чёрными'}. Пока партия идёт по теории, подсказываю ходы дебюта, потом до конца партии советы движка. В достижения не идёт.` : '';
  $('bot-list').innerHTML = Object.entries(BOTS).map(([id, b]) => `<button data-bot="${id}" class="bot${id === settings.bot ? ' on' : ''}">
      <span class="ava">${b.name[0]}</span><span class="grow"><b>${b.name}</b><span class="tag">≈ ${b.elo} Elo · ${b.about}</span></span></button>`).join('');
  $('new-character-hint').textContent = Ch.CHARACTERS[settings.character]?.about || '';
  const n = settings.botOpenings.length;
  $('btn-bot-openings').textContent = n ? `Дебюты бота: выбрано ${n}` : 'Дебюты бота: любые (выбрать)';
}
function openNewGame() {
  fillSelect($('new-character'), Ch.CHARACTERS, settings.character);
  $('new-train').innerHTML = ['w', 'b'].map((side) => `<optgroup label="${side === 'w' ? 'За белых' : 'За чёрных'}">${OPENINGS.filter((o) => o.side === side).map((o) => `<option value="${o.id}">${o.name}</option>`).join('')}</optgroup>`).join('');
  $('new-train').value = settings.train;
  for (const s of ['w', 'b']) {
    $('new-local-' + s).innerHTML = '<option value="">Без подсказок</option>' + OPENINGS.filter((o) => o.side === s).map((o) => `<option value="${o.id}">${o.name}</option>`).join('');
  }
  $('new-local-w').value = settings.localW;
  $('new-local-b').value = settings.localB;
  fillSelect($('new-time'), Clock.TIME_CONTROLS, settings.time);
  renderNewGame();
  $('dlg-new').showModal();
}
$('new-mode').onclick = (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) { settings.mode = v; renderNewGame(); } };
$('new-color').onclick = (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) { settings.color = v; renderNewGame(); } };
$('new-kind').onclick = (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) { settings.kind = v; renderNewGame(); } };
$('new-train').onchange = (e) => { settings.train = e.target.value; renderNewGame(); };
$('new-local-w').onchange = (e) => { settings.localW = e.target.value; };
$('new-local-b').onchange = (e) => { settings.localB = e.target.value; };
$('new-time').onchange = (e) => { settings.time = e.target.value; };
$('new-character').onchange = (e) => { settings.character = e.target.value; renderNewGame(); };
$('bot-list').onclick = (e) => { const v = e.target.closest('[data-bot]')?.dataset.bot; if (v) { settings.bot = v; renderNewGame(); } };
$('btn-bot-openings').onclick = () => {
  $('botop-list').innerHTML = ['w', 'b'].map((side) => `<div class="ach-group">${side === 'w' ? 'Дебюты белых' : 'Дебюты чёрных'}</div>`
    + OPENINGS.filter((o) => o.side === side).map((o) => `<label class="check"><input type="checkbox" value="${o.id}"${settings.botOpenings.includes(o.id) ? ' checked' : ''}> ${o.name}</label>`).join('')).join('');
  $('dlg-botop').showModal();
};
$('btn-botop-clear').onclick = () => { for (const i of $('botop-list').querySelectorAll('input')) i.checked = false; };
$('btn-botop-done').onclick = () => {
  settings.botOpenings = [...$('botop-list').querySelectorAll('input:checked')].map((i) => i.value);
  $('dlg-botop').close();
  renderNewGame();
};
$('btn-new-cancel').onclick = () => $('dlg-new').close();
$('btn-new-start').onclick = () => {
  saveSettings();
  $('dlg-new').close();
  boardTab = settings.mode === 'puzzle' ? 'puzzle' : 'game';
  showTab(boardTab, false);
  if (boardTab === 'puzzle') newPuzzle(); else newGame();
};

$('btn-new').onclick = () => {
  if (review) closeReview();
  if (game?.ranked && !game.result && game.moves.length) {
    if (!confirm('Бросить рейтинговую партию? Засчитается поражение.')) return;
    token++;
    busy = false;
    game.result = { winner: game.player === 'w' ? 'b' : 'w', reason: 'Партия брошена' };
    persist();
    finish();
    $('dlg-result').close();
  } else if (game && game.mode !== 'puzzle' && !game.result && game.moves.length && !confirm('Бросить текущую партию? Она не попадёт в статистику.')) return;
  openNewGame();
};
$('btn-undo').onclick = undo;
$('btn-resign').onclick = resign;
$('btn-retry').onclick = () => { hideError(); maybeAiTurn(); };
$('btn-analyze').onclick = () => analyze(game, $('btn-analyze'), $('analysis-status'));
$('btn-review-analyze').onclick = () => analyze(review, $('btn-review-analyze'), $('status'));
$('btn-review-close').onclick = closeReview;
$('btn-copy-pgn').onclick = (e) => copyText(pgnOf(game), e.target);
$('btn-review-pgn').onclick = (e) => {
  if (!review) return copyText(pgnOf(game), e.target);
  const me = review.me || 'Я';
  const opp = review.opp || 'Соперник';
  // у записей из облака PGN не хранится, собираем из ходов
  copyText(review.pgn || L.buildPgn(review, review.player === 'w' ? me : opp, review.player === 'w' ? opp : me), e.target);
};
$('btn-result-new').onclick = () => { $('dlg-result').close(); openNewGame(); };
$('btn-result-close').onclick = () => $('dlg-result').close();
$('btn-result-challenge').onclick = () => {
  $('dlg-result').close();
  const ch = load(K.challenge, null);
  if (!ch || ch.finished || !ch.learned) return showChallenge();
  startChallengeGame(chOpening(ch));
};
$('status').onclick = () => { if (!review && viewPly == null && game?.result && game.mode !== 'puzzle') showResult(); };

// ---------- история и статистика ----------
const HIST_PAGE = 20;
let histPage = 0;
function renderHistory(page = 0) {
  const hist = load(K.history, []);
  const pages = Math.max(1, Math.ceil(hist.length / HIST_PAGE));
  histPage = Math.min(Math.max(0, page), pages - 1);
  const groups = new Map();
  for (const h of V.counted(hist)) {
    const key = (h.mode === 'claude' ? 'Claude · ' : h.mode === 'import' ? '' : 'Stockfish · ') + h.group;
    const s = groups.get(key) || { win: 0, loss: 0, draw: 0 };
    s[h.outcome]++;
    groups.set(key, s);
  }
  const rows = [...groups.entries()].sort().map(([k, s]) =>
    `<tr><td>${k}</td><td class="n">${s.win}</td><td class="n">${s.loss}</td><td class="n">${s.draw}</td></tr>`).join('');
  $('stats').innerHTML = (rows
    ? `<table><tr><th>Соперник</th><th class="n">В</th><th class="n">П</th><th class="n">Н</th></tr>${rows}</table>`
    : '<p class="muted">Пока нет сыгранных партий.</p>')
    + `<p class="muted">Задачи: рейтинг ${pz.rating}, решено ${pz.solved}, не решено ${pz.failed}.</p>`;
  const list = $('history-list');
  list.innerHTML = '';
  for (const h of hist.slice(histPage * HIST_PAGE, (histPage + 1) * HIST_PAGE)) {
    const d = document.createElement('div');
    d.className = 'game-item';
    const res = { win: 'Победа', loss: 'Поражение', draw: 'Ничья' }[h.outcome];
    d.classList.toggle('void', !!h.void);
    d.innerHTML = `<div>${new Date(h.date).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })} · ${h.opponent}</div>
      <div><b class="res-${h.outcome}">${res}</b> <span class="muted">(${h.reason})</span>${h.void ? ' <span class="void-tag">не засчитано (технический сбой)</span>' : ''}</div>
      <div class="acc-line">${R.playedLine(h) ? 'Ты: ' + R.playedLine(h) : '<span class="muted">без разбора</span>'}</div>
      <div class="row"><button class="small">Открыть</button><button class="small">Скопировать PGN</button><button class="small">${h.void ? 'Вернуть в зачёт' : 'Не засчитать'}</button></div>`;
    const [openBtn, copyBtn, voidBtn] = d.querySelectorAll('button');
    openBtn.onclick = () => openReview(h);
    copyBtn.onclick = (e) => copyText(h.pgn, e.target);
    voidBtn.onclick = () => setVoid(h);
    list.appendChild(d);
  }
  $('hist-pager').hidden = pages < 2;
  $('hist-page').textContent = `${histPage + 1} / ${pages}`;
  $('hist-prev').disabled = histPage === 0;
  $('hist-next').disabled = histPage >= pages - 1;
}
// «Не засчитать» / «Вернуть в зачёт»: пометка партии и откат её Эло
function setVoid(h) {
  if (!h.void && !confirm('Не засчитывать эту партию? Она останется в истории, но уйдёт из статистики, наград и двойника, а изменение рейтинга за неё откатится.')) return;
  const r = V.toggleVoid(load(K.history, []), h.id, ranked, equal);
  if (!r) return;
  save(K.history, r.hist);
  if (r.ranked !== ranked) { ranked = r.ranked; save(K.ranked, ranked); cloud.saveRanked(ranked.rating).catch(() => {}); }
  if (r.equal !== equal) { equal = r.equal; save(K.equal, equal); }
  twinCache = null;
  pushSync();
  if (cloud.me) cloud.saveVoid(h.id, !h.void).catch((e) => console.warn('Пометка партии на сервере:', e.message));
  renderHistory(histPage);
}
const histGo = (d) => { renderHistory(histPage + d); $('history-list').scrollIntoView({ block: 'start' }); };
$('hist-prev').onclick = () => histGo(-1);
$('hist-next').onclick = () => histGo(1);
$('btn-history').onclick = () => { renderHistory(); $('dlg-history').showModal(); };
$('btn-history-close').onclick = () => $('dlg-history').close();

// ---------- импорт с chess.com ----------
let impColor = 'w';
const importId = (p) => p.link || [p.date, p.white, p.black, p.moves.length, p.moves.at(-1)].join('|');

function importGame(pgn) {
  let p;
  try {
    p = parseImportedPgn(pgn, settings.chesscomUser);
  } catch (e) {
    $('imp-status').textContent = e.message;
    return;
  }
  const player = p.player || impColor;
  const id = importId(p);
  const hist = load(K.history, []);
  let h = hist.find((x) => x.id === id);
  if (!h) {
    const opp = player === 'w' ? p.black : p.white;
    const oppElo = player === 'w' ? p.blackElo : p.whiteElo;
    const d = new Date(p.date);
    h = {
      id, date: (isNaN(d) ? new Date() : d).toISOString(), mode: 'import', group: 'chess.com',
      opponent: `${opp}${oppElo ? ` (${oppElo})` : ''}${p.link.includes('chess.com') ? ', chess.com' : ''}`,
      outcome: p.winner == null ? 'draw' : p.winner === player ? 'win' : 'loss',
      reason: p.reason, pgn: pgn.trim(), cost: 0, player, moves: p.moves, analysis: null, opening: p.opening,
    };
    hist.unshift(h);
    save(K.history, hist.slice(0, 300));
    syncHistory();
  }
  $('dlg-import').close();
  openReview(h);
  if (!review.analysis) analyze(review, $('btn-review-analyze'), $('status'));
}

function renderImportColor() {
  for (const b of $('imp-color').children) b.classList.toggle('on', b.dataset.v === impColor);
}

async function loadChesscom() {
  const user = $('imp-user').value.trim();
  if (!user) return;
  settings.chesscomUser = user;
  saveSettings();
  const st = $('imp-status');
  const list = $('imp-list');
  st.textContent = 'Загружаю партии…';
  list.innerHTML = '';
  let games;
  try {
    games = await fetchChesscomGames(user);
  } catch (e) {
    st.textContent = e.message;
    return;
  }
  st.textContent = games.length ? '' : 'За последние месяцы партий нет.';
  const done = new Set(load(K.history, []).filter((h) => h.analysis).map((h) => h.id));
  const me = user.toLowerCase();
  for (const g of games) {
    const mine = g.white.username.toLowerCase() === me ? g.white : g.black;
    const opp = mine === g.white ? g.black : g.white;
    const res = mine.result === 'win' ? 'win' : ['checkmated', 'resigned', 'timeout', 'abandoned', 'lose'].includes(mine.result) ? 'loss' : 'draw';
    const d = document.createElement('div');
    d.className = 'game-item';
    const link = (g.pgn.match(/\[Link "([^"]*)"\]/) || [])[1];
    d.innerHTML = `<div>${new Date(g.end_time * 1000).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })} · ${g.time_class} · ${mine === g.white ? 'белыми' : 'чёрными'}</div>
      <div><b class="res-${res}">${{ win: 'Победа', loss: 'Поражение', draw: 'Ничья' }[res]}</b> против ${opp.username} (${opp.rating})</div>
      <div class="row"><button class="small">${done.has(link) ? 'Открыть разбор' : 'Разобрать'}</button></div>`;
    d.querySelector('button').onclick = () => importGame(g.pgn);
    list.appendChild(d);
  }
}

$('btn-import').onclick = $('btn-more-import').onclick = () => {
  $('dlg-history').close();
  $('imp-user').value = settings.chesscomUser;
  $('imp-status').textContent = '';
  renderImportColor();
  $('dlg-import').showModal();
  if (settings.chesscomUser && !$('imp-list').children.length) loadChesscom();
};
$('btn-imp-load').onclick = loadChesscom;
$('imp-user').onkeydown = (e) => { if (e.key === 'Enter') loadChesscom(); };
$('imp-color').onclick = (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) { impColor = v; renderImportColor(); } };
$('btn-imp-pgn').onclick = () => { const v = $('imp-pgn').value; if (v.trim()) importGame(v); };
$('btn-imp-close').onclick = () => $('dlg-import').close();

// ---------- старт ----------
// iOS разблокирует звук только на touchend/click, pointerdown не считается
for (const ev of ['pointerdown', 'touchend', 'click']) document.addEventListener(ev, unlockAudio, { passive: true });
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// ---------- вкладки ----------
function showScreen(name) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== 'scr-' + name;
  window.scrollTo(0, 0);
}

// t: game | puzzle | profile | friends | more | person; load = подгрузить слот партии/задачи на доску
function showTab(t, load = true) {
  const tabOf = { person: 'friends', openings: 'more', opening: 'more', ranked: 'profile', home: 'game', mod: 'game', modmenu: 'game', coop: 'game', coopmenu: 'game', challenge: 'game' };
  for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.tab === (tabOf[t] || t));
  const board = t === 'game' || t === 'puzzle';
  showScreen(board ? 'game' : t);
  if (t === 'profile') renderProfile();
  if (t === 'ranked') renderRanked();
  if (t === 'home') renderHome();
  if (t === 'friends') renderFriends();
  if (board && load && (t !== boardTab || review)) switchBoard(t);
}

function switchBoard(t) {
  cg.cancelPremove();
  boardTab = t;
  review = null;
  token++;
  busy = false;
  viewPly = null;
  hint = null;
  hideError();
  game = load(t === 'puzzle' ? K.pzGame : K.game, null);
  render();
  if (!game) return t === 'puzzle' ? newPuzzle() : openNewGame();
  render();
  updateEval();
  if (!game.result) maybeAiTurn();
}

$('tabs').onclick = (e) => { const t = e.target.closest('[data-tab]')?.dataset.tab; if (t) showTab(t === 'game' ? 'home' : t); };

// Партии из аккаунта, которых нет на телефоне; возвращает {total, merged}
async function restoreGames() {
  const remote = await cloud.myGames();
  const merged = Sync.mergeHistory(load(K.history, []), remote);
  if (merged) { save(K.history, merged); twinCache = null; pushSync(); }
  return { total: remote.length, merged };
}

// Неотправленные партии уходят в аккаунт; synced ставится только после ответа сервера
async function syncHistory() {
  if (!cloud.me) return;
  try {
    let up = [];
    try { up = await cloud.uploadGames(load(K.history, [])); } catch (e) { console.warn('Выгрузка партий:', e.message); }
    const done = new Set(up.map((h) => h.id));
    if (done.size) {
      const hist = load(K.history, []);
      for (const h of hist) if (done.has(h.id)) h.synced = true; // shortcut: правка разбора во время загрузки потеряет флаг, редкость
      save(K.history, hist);
    }
    // обратно: партии из аккаунта, которых нет на телефоне (после удаления приложения с экрана)
    const { merged } = await restoreGames();
    if (merged) {
      if (!$('scr-profile').hidden) renderProfile();
      if (!$('scr-home').hidden) renderHome();
    }
  } catch (e) {
    console.warn('Синхронизация не удалась:', e.message);
  }
}

initOpenings({ showTab, sound: () => settings.sound, changed: () => pushSync() });
initMods({ showTab, engine, sound: () => settings.sound, feedback: moveFeedback, askPromotion, played: markActive });
initCoop({ showTab, engine, sound: () => settings.sound, feedback: moveFeedback, askPromotion, played: markActive });
$('btn-more-openings').onclick = showOpenings;
$('btn-more-ranked').onclick = () => showTab('ranked');

// ---------- главный экран ----------
const daysWord = (n) => (n % 10 === 1 && n % 100 !== 11 ? 'день' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'дня' : 'дней');
function renderHome() {
  const g = load(K.game, null);
  const live = g && !g.result && g.moves?.length;
  const d = ranked.rating != null ? Rk.divisionOf(ranked.rating) : null;
  const st = Aw.liveStreak(streak);
  const today = Aw.playedToday(streak);
  const flame = '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-4-1-6 1-9.5z"/></svg>';
  $('scr-home').innerHTML = `<div class="home-head"><h1>Шахматы</h1>
      <span class="streak-chip${today ? ' on' : ''}">${flame} ${st} ${daysWord(st)}</span></div>
    ${today ? '' : `<p class="muted small-text">${st ? 'Сыграй партию или реши задачу сегодня, чтобы серия не прервалась.' : 'Сыграй партию или реши задачу, чтобы начать серию дней.'}</p>`}
    ${live ? `<button class="card home-continue" data-go="continue"><b>Продолжить партию</b><span class="muted small-text">${esc(opponentLabel(g))} · ход ${Math.ceil(g.moves.length / 2)}</span></button>` : ''}
    <div class="home-grid">
      <button data-go="ranked" class="home-wide"><span class="div-badge" style="--c:${d ? d.color : '#666'}">${d ? d.name[0] : '?'}</span>
        <span class="grow"><b>Рейтинговая</b><span>${d ? `${d.label} · ${ranked.rating}` : `калибровка ${ranked.placed} из ${Rk.PLACEMENT}`}</span></span></button>
      <button data-go="equal"><b>Ровня</b><span>бот на твоём уровне · ${equal.rating}</span></button>
      <button data-go="stockfish"><b>С ботом</b><span>боты с характером, тренировка дебюта</span></button>
      <button data-go="twin"><b>Против себя</b><span>двойник из твоих партий</span></button>
      <button data-go="local"><b>Вдвоём</b><span>на одном телефоне</span></button>
      <button data-go="puzzle"><b>Задачи</b><span>рейтинг ${pz.rating}</span></button>
      <button data-go="openings"><b>Дебюты</b><span>дебюты и гамбиты, тренировка</span></button>
      <button data-go="daily"><b>Задача дня</b><span>${load(K_DAILY, {}).day === dayUTC() ? 'решена сегодня' : 'одна на всех, таблица друзей'}</span></button>
      <button data-go="mistakes"><b>Мои ошибки</b><span>позиции, где ты ошибся</span></button>
      <button data-go="challenge"><b>Челлендж</b><span>${challengeLine()}</span></button>
      <button data-go="coop"><b>Вдвоём против бота</b><span>с другом по сети, выбираете ход вместе</span></button>
      <button data-go="mod"><b>Мод со скиллами</b><span>портал, связь, обмен, возрождение</span></button>
    </div>`;
}
$('scr-home').onclick = (e) => {
  const v = e.target.closest('[data-go]')?.dataset.go;
  if (!v) return;
  if (v === 'continue') return showTab('game');
  if (v === 'puzzle') return showTab('puzzle');
  if (v === 'openings') return showOpenings();
  if (v === 'daily') return startDaily();
  if (v === 'mistakes') return startMistake();
  if (v === 'mod') return showModMenu();
  if (v === 'coop') return showCoopMenu();
  if (v === 'challenge') return showChallenge();
  settings.mode = v;
  saveSettings();
  showTab('game');
  if (!$('dlg-new').open) $('btn-new').click();
};

// ---------- прогресс в аккаунте ----------
// brill: последние блестящие ходы, их видят другие в профиле
function brillData() {
  const list = myBrilliants().slice(0, 20).map(({ h, ply, san }) => ({ id: h.id, d: h.date, o: h.opponent, p: ply, s: san }));
  return list.length ? list : cloud.me?.app_data?.brill || []; // история ещё не скачана: не затираем аккаунт
}
const syncData = () => ({ ranked, equal, openings: load(K.openings, {}), ach: { ...achStore }, streak, settings, brill: brillData() });
let syncTimer = 0;
function pushSync() {
  if (!cloud.me) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => cloud.saveAppData(syncData()).catch(() => {}), 1500);
}
// При входе: сливаем телефон и аккаунт, ничего не теряя
function pullSync() {
  const remote = cloud.me.app_data || {};
  const m = Sync.mergeAll(syncData(), remote);
  ranked = { ...Rk.newState(), ...m.ranked };
  save(K.ranked, ranked);
  if (m.equal) { equal = m.equal; save(K.equal, equal); }
  setProgress(m.openings);
  Object.assign(achStore, m.ach);
  save(K.ach, achStore);
  streak = { ...Aw.newStreak(), ...m.streak };
  save(K.streak, streak);
  if (m.settings && m.settings !== settings) { // с другого устройства
    Object.assign(settings, m.settings);
    save(K.settings, settings);
    applyTheme();
    applyPieces();
    cg.set({ premovable: { enabled: settings.premoves } });
  }
  if (JSON.stringify(m) !== JSON.stringify(remote)) pushSync();
}

// ---------- рейтинг и дивизионы ----------
function rankResultText(rr) {
  if (rr.challenge) return rr.text;
  if (rr.equal) { const d = rr.after - rr.before; return `Ровня: ${rr.before} → ${rr.after} (${d >= 0 ? '+' : ''}${d}). Следующая партия на уровне ${rr.after}`; }
  if (rr.placement) {
    return rr.rating == null
      ? `Калибровка: ${rr.placed} из ${Rk.PLACEMENT}`
      : `Калибровка завершена. Твой рейтинг: ${rr.rating}, ${Rk.divisionOf(rr.rating).label}`;
  }
  const d = rr.after - rr.before;
  const was = Rk.divisionOf(rr.before).label;
  const now = Rk.divisionOf(rr.after).label;
  return `Рейтинг: ${rr.before} → ${rr.after} (${d >= 0 ? '+' : ''}${d})` + (was !== now ? `. ${d > 0 ? 'Новый дивизион' : 'Понижение'}: ${now}` : '');
}

// Место в мире для Champion: подставляется в .champ-place после отрисовки
function fillPlace() {
  const els = document.querySelectorAll('.champ-place');
  if (!els.length) return;
  const set = (t) => { for (const e of els) e.textContent = t; };
  if (!cloud.me) return set('войди в аккаунт, чтобы попасть в мировой рейтинг');
  cloud.worldPlace(ranked.rating).then((n) => set(`#${n} в мире`)).catch(() => set('мировой рейтинг недоступен'));
}

function rankedCard() {
  const r = ranked.rating;
  const d = r != null ? Rk.divisionOf(r) : null;
  setTimeout(fillPlace);
  return `<button class="card rank-card" id="btn-ranked-open">
    <span class="div-badge" style="--c:${d ? d.color : '#666'}">${d ? d.name[0] : '?'}</span>
    <span class="grow"><b>${d ? d.label : 'Без рейтинга'}</b><span class="muted small-text">${r != null ? `Рейтинг ${r} · ${d.next ? 'путь дивизионов' : '<span class="champ-place"></span>'}` : `Калибровка: ${ranked.placed} из ${Rk.PLACEMENT}`}</span></span>
    <span class="muted">›</span></button>`;
}

function renderRanked() {
  const r = ranked.rating;
  const d = r != null ? Rk.divisionOf(r) : null;
  let head;
  if (!d) {
    head = `<div class="card"><b>Калибровка</b><p class="muted small-text">Сыграно ${ranked.placed} из ${Rk.PLACEMENT}. После ${Rk.PLACEMENT} партий против ботов получишь рейтинг и дивизион.</p>
      <div class="wl"><i style="width:${(ranked.placed / Rk.PLACEMENT) * 100}%;background:var(--accent)"></i></div></div>`;
  } else {
    const pct = d.next ? ((r - d.tierMin) / (d.next - d.tierMin)) * 100 : 100;
    head = `<div class="card rank-head"><span class="div-badge big" style="--c:${d.color}">${d.name[0]}</span>
      <div class="grow"><b>${d.label}</b><div class="rank-num">${r}</div>
      <div class="wl"><i style="width:${pct}%;background:${d.color}"></i></div>
      <span class="muted small-text">${d.next ? `До ${d.nextLabel}: ${d.next - r} Elo` : '<span class="champ-place"></span>'} · лучший ${ranked.peak}</span></div></div>`;
  }
  const ladder = Rk.DIVISIONS.slice().reverse().map((x, i, a) => {
    const top = i === 0 ? '+' : `–${a[i - 1].min - 1}`;
    const cur = d && d.id === x.id;
    const done = d && x.min <= r && !cur;
    return `<div class="ladder-row${cur ? ' cur' : ''}${done ? ' done' : ''}"><span class="div-badge" style="--c:${x.color}">${x.name[0]}</span>
      <span class="grow"><b>${x.name}</b><span class="muted small-text">${x.min}${top}</span></span>${cur ? '<span class="tag-cur">ты здесь</span>' : done ? '<span class="res-win">✓</span>' : ''}</div>`;
  }).join('');
  const log = ranked.log.slice(0, 10).map((g) => {
    const res = g.score === 1 ? 'Победа' : g.score === 0 ? 'Поражение' : 'Ничья';
    const delta = g.placement ? 'калибровка' : `${g.after - g.before >= 0 ? '+' : ''}${g.after - g.before}`;
    return `<div class="ladder-row"><span class="grow">${res} · соперник ${g.opp}</span><span class="${g.score === 1 ? 'res-win' : g.score === 0 ? 'res-loss' : 'muted'}">${delta}</span></div>`;
  }).join('');
  $('scr-ranked').innerHTML = `<button class="link" id="rk-back">‹ Профиль</button><h1>Рейтинг</h1>${head}
    <button class="primary" id="rk-play" style="width:100%">${d ? 'Играть рейтинговую партию' : 'Играть калибровочную партию'}</button>
    <div class="section-title">Путь дивизионов</div><div class="card ladder">${ladder}</div>
    ${log ? `<div class="section-title">Последние партии</div><div class="card ladder">${log}</div>` : ''}`;
  fillPlace();
  $('rk-back').onclick = () => showTab('profile');
  $('rk-play').onclick = () => {
    settings.mode = 'ranked';
    saveSettings();
    showTab('game');
    if (!$('dlg-new').open) $('btn-new').click();
  };
}
$('scr-profile').addEventListener('click', (e) => { if (e.target.closest('#btn-ranked-open')) showTab('ranked'); });

// Открытые дебюты храним отдельно: история обрезается до 300 партий, а достижения не должны пропадать
const achStore = load(K.ach, {}); // id -> дата первой партии
function syncAch(hist) {
  let changed = false;
  for (const [id, u] of A.unlocked(hist)) if (!achStore[id]) { achStore[id] = u.date; changed = true; }
  if (changed) save(K.ach, achStore);
}
syncAch(load(K.history, []));

initSocial({
  restoreGames,
  brilliants: myBrilliants,
  analyzeAll,
  bulk: () => bulk,
  rankedCard,
  awards: awardsNow,
  streak: () => Aw.liveStreak(streak),
  rankedRating: () => ranked.rating,
  achievements: () => ({ ids: new Set(Object.keys(achStore)), counts: A.unlocked(load(K.history, [])) }),
  history: () => load(K.history, []),
  pz: () => pz,
  openReview,
  showTab,
});
cloud.init(() => {
  if (cloud.me) {
    if (pz.rating !== cloud.me.puzzle_rating || pz.solved !== cloud.me.puzzles_solved) {
      // задачи: берём лучшее из устройства и аккаунта
      if (cloud.me.puzzles_solved > pz.solved) { pz.rating = cloud.me.puzzle_rating; pz.solved = cloud.me.puzzles_solved; savePz(); }
      else cloud.savePuzzles(pz.rating, pz.solved).catch(() => {});
    }
    syncHistory();
    pullSync();
    if (ranked.rating != null && cloud.me.ranked_rating !== ranked.rating) cloud.saveRanked(ranked.rating).catch(() => {});
  }
  if (!$('scr-profile').hidden) renderProfile();
  if (!$('scr-friends').hidden) renderFriends();
  if (!$('scr-home').hidden) renderHome();
  if (game) render();
});

// вернулся в приложение: подтягиваем то, что сделано на другом устройстве (не чаще раза в минуту)
let lastPull = 0;
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !cloud.me || Date.now() - lastPull < 60000) return;
  lastPull = Date.now();
  try { await cloud.refreshMe(); pullSync(); await syncHistory(); } catch { /* сеть */ }
});

showTab('home');
render();
if (game) {
  updateEval();
  if (!game.result) maybeAiTurn();
}
